// View 4: one row per model, sorted by sensitivity, with a dot at the year its 20-year average global
// warming first reaches +2 °C.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { LIKELY, hasRun, isIncluded, groupOf, medianYear, fmtLevel, fmtTcr } from '../lib/core.js';
import { makeChart, xAxis, axisTitles, duration, placeLabel, textBox } from '../lib/ui.js';

export function createArrivalPanel(root, ctx) {
  const { data, store, tooltip } = ctx;
  const caption = root.querySelector('.caption');
  const rows = data.models;
  const frame = makeChart(root.querySelector('.chart'), {
    label: 'Dot plot of the year each model first reaches 2 degrees of global warming, models sorted by sensitivity.',
  });
  const { g, w, h } = frame;
  const x = d3.scaleLinear().range([0, w]);
  const yb = d3.scaleBand().domain(rows.map((m) => m.id)).range([0, h]);
  const cy = (m) => yb(m.id) + yb.bandwidth() / 2;
  const unreachedX = w + 30;
  let current = null;

  // Rows inside the IPCC likely range share the wash used for that range in view 1.
  const likely = rows.filter((m) => groupOf(m) === 'likely');
  let likelyLabel = null;
  if (likely.length) {
    const top = yb(likely[0].id), bottom = yb(likely[likely.length - 1].id) + yb.bandwidth();
    g.append('rect').attr('class', 'wash').attr('x', 0).attr('width', w).attr('y', top).attr('height', bottom - top);
    likelyLabel = g.append('text').attr('class', 'label-muted').attr('x', 6).attr('y', bottom - 6)
      .attr('text-anchor', 'start').text('IPCC likely range');
  }
  const gGrid = g.append('g').attr('class', 'grid');
  const updateX = xAxis(g, h);
  axisTitles(g, frame, 'Year', 'Models, most sensitive at top');
  g.append('text').attr('class', 'label-muted').attr('x', unreachedX).attr('y', -8).attr('text-anchor', 'middle').text('Not reached');
  const gMedians = g.append('g').style('pointer-events', 'none');
  const gDots = g.append('g').style('pointer-events', 'none');
  const gFocus = g.append('g').style('pointer-events', 'none');

  g.append('g').selectAll('rect').data(rows, (m) => m.id).join('rect')
    .attr('x', 0).attr('width', w + 46).attr('y', (m) => yb(m.id)).attr('height', yb.bandwidth())
    .attr('fill', 'transparent')
    .on('pointerenter pointermove', (event, m) => {
      if (store.get().hover !== m.id) store.set({ hover: m.id });
      const state = store.get();
      const c = crossing(m, state);
      tooltip.show(event, {
        title: m.id,
        sub: m.institution,
        rows: [
          { value: c.status === 'year' ? String(c.year) : c.status === 'unreached' ? 'Not reached in available data' : 'no run',
            label: `reaches ${fmtLevel(state.level)}`, color: ctx.color(m.tcr), dot: true },
          { value: fmtTcr(m.tcr), label: 'sensitivity (TCR)' },
        ],
      });
    })
    .on('pointerleave', () => { tooltip.hide(); store.set({ hover: null }); });

  function crossing(m, state) {
    if (!hasRun(m, state.scenario)) return { status: 'none' };
    const yr = m.crossing[state.scenario]?.[String(state.level)];
    return yr == null ? { status: 'unreached' } : { status: 'year', year: yr };
  }

  function render(state) {
    const dur = state.live ? 0 : duration(500);
    const items = rows.map((m) => ({ m, inc: isIncluded(m, state.screen), ...crossing(m, state) }));
    const yrs = items.filter((d) => d.status === 'year').map((d) => d.year);
    x.domain([Math.floor(Math.min(2000, (d3.min(yrs) ?? 2000) - 2) / 10) * 10, 2100]);
    updateX(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')), dur);
    gGrid.transition().duration(dur).call(d3.axisBottom(x).ticks(6).tickSize(h).tickFormat(''));

    const dots = items.filter((d) => d.status !== 'none');
    gDots.selectAll('circle').data(dots, (d) => d.m.id)
      .join((enter) => enter.append('circle').attr('r', 4).attr('cy', (d) => cy(d.m))
        .attr('cx', (d) => (d.status === 'year' ? x(d.year) : unreachedX)))
      .transition().duration(dur)
      .attr('cx', (d) => (d.status === 'year' ? x(d.year) : unreachedX))
      .attr('cy', (d) => cy(d.m))
      .attr('fill', (d) => (d.inc && d.status === 'year' ? ctx.color(d.m.tcr) : ctx.pal.bg))
      .attr('stroke', (d) => (!d.inc ? ctx.pal.excluded : d.status === 'year' ? ctx.pal.bg : ctx.color(d.m.tcr)))
      .attr('stroke-width', 1.5);

    // Median year for models above the IPCC range and for the rest, drawn across their own rows.
    const groups = [
      { key: 'hot', test: (m) => m.tcr > LIKELY[1] },
      { key: 'rest', test: (m) => m.tcr <= LIKELY[1] },
    ].map((grp) => {
      const members = items.filter((d) => grp.test(d.m) && d.inc && d.status !== 'none');
      const groupRows = items.filter((d) => grp.test(d.m));
      return {
        key: grp.key,
        median: medianYear(members.map((d) => (d.status === 'year' ? d.year : Infinity))),
        rows: groupRows.map((d) => d.m),
        top: groupRows.length ? yb(groupRows[0].m.id) : 0,
        bottom: groupRows.length ? yb(groupRows[groupRows.length - 1].m.id) + yb.bandwidth() : 0,
      };
    });
    const med = gMedians.selectAll('g').data(groups.filter((d) => Number.isFinite(d.median)), (d) => d.key)
      .join((enter) => {
        const e = enter.append('g');
        e.append('line').attr('stroke-width', 1.25);
        e.append('text').attr('class', 'label-strong halo').attr('text-anchor', 'start');
        return e;
      });
    const mx = (d) => x(d.median);
    med.select('line').attr('stroke', ctx.pal.ink).transition().duration(dur)
      .attr('x1', mx).attr('x2', mx).attr('y1', (d) => d.top + 1).attr('y2', (d) => d.bottom - 1);
    // Each label sits beside its line, in the first row (from the top) where it covers no dot or label.
    const dotsAt = dots.map((d) => [d.status === 'year' ? x(d.year) : unreachedX, cy(d.m)]);
    const taken = likelyLabel ? [textBox(likelyLabel)] : [];
    med.select('text').text((d) => String(Math.round(d.median)))
      .each(function (d) {
        const sides = [[5, 'start'], [-5, 'end']];
        const spots = d.rows.flatMap((m) => sides.map(([dx, anchor]) => ({ x: mx(d) + dx, y: cy(m) + 4, anchor })));
        d.spot = placeLabel(spots, this.getComputedTextLength(), { dots: dotsAt, boxes: taken });
      })
      .attr('text-anchor', (d) => d.spot.anchor)
      .transition().duration(dur)
      .attr('x', (d) => d.spot.x).attr('y', (d) => d.spot.y);
    current = { items, groups };

    const [hot, rest] = groups;
    const kept = items.filter((d) => d.inc && d.status !== 'none');
    const reached = kept.filter((d) => d.status === 'year').map((d) => d.year);
    const level = fmtLevel(state.level);
    if (!kept.length) {
      caption.textContent = 'No selected models have a run for this scenario.';
    } else if (!reached.length) {
      caption.textContent = `None of the ${kept.length} selected models reach ${level} in the available data.`;
    } else if (Number.isFinite(hot.median) && Number.isFinite(rest.median)) {
      caption.textContent = `Median year to reach ${level}: ${Math.round(hot.median)} for models above the IPCC range, `
        + `${Math.round(rest.median)} for the rest.`;
      if (reached.length < kept.length) {
        caption.textContent += ` ${reached.length} of ${kept.length} selected models reach ${level} in the available data.`;
      }
    } else {
      const [first, last] = d3.extent(reached);
      const span = first === last ? `in ${first}` : `between ${first} and ${last}`;
      caption.textContent = `${reached.length} of ${kept.length} selected models `
        + `${reached.length === 1 ? 'reaches' : 'reach'} ${level} ${span} in the available data.`;
      if (hot.median != null && rest.median != null) {
        if (Number.isFinite(hot.median)) {
          caption.textContent += ` The median is ${Math.round(hot.median)} for models above the IPCC range.`;
        } else if (Number.isFinite(rest.median)) {
          caption.textContent += ` The median is ${Math.round(rest.median)} for models at or below the IPCC range.`;
        }
      }
    }
    highlight(state.hover);
  }

  function highlight(id) {
    gFocus.selectAll('*').remove();
    gMedians.selectAll('text').attr('opacity', null);
    const d = id && current?.items.find((it) => it.m.id === id);
    if (!d || d.status === 'none') return;
    const cx = d.status === 'year' ? x(d.year) : unreachedX;
    gFocus.append('circle').attr('cx', cx).attr('cy', cy(d.m)).attr('r', 7.5)
      .attr('fill', 'none').attr('stroke', ctx.pal.ink).attr('stroke-width', 1.25);
    const name = gFocus.append('text').attr('class', 'label-strong halo').attr('x', cx - 11).attr('y', cy(d.m) + 4)
      .attr('text-anchor', 'end').text(d.m.id);
    // The hovered model's name wins: a median label it would cover is hidden until the hover ends.
    const [a0, b0, a1, b1] = textBox(name);
    gMedians.selectAll('text').attr('opacity', function () {
      const [c0, d0, c1, d1] = textBox(d3.select(this));
      return a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1 ? 0 : null;
    });
  }

  return {
    update(state, prev) {
      const changed = (k) => !prev || state[k] !== prev[k];
      if (['scenario', 'screen', 'theme', 'level'].some(changed)) render(state);
      else if (changed('hover')) highlight(state.hover);
    },
  };
}

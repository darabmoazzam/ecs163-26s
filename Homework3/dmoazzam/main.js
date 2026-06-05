// =============================================================================
// ECS 163 - Homework 3: Interactive Pokemon Dashboard (focus + context)
//
// Extends the HW2 dashboard with interaction + animated transitions, supporting
// a drill-down exploration flow:
//
//   OVERVIEW (bar chart)  -> SELECTION: click a primary-type bar to filter the
//                            whole dashboard to that type (animated fade).
//   FOCUS (scatter plot)  -> BRUSHING: drag a box over Attack-vs-Defense to
//                            select a subset of Pokemon.
//   ADVANCED (parallel    -> reacts to both: shows the stat profiles of the
//   coordinates)             currently selected / brushed Pokemon.
//
// Interaction techniques implemented (>= 2 required): SELECTION + BRUSHING.
// Animated transitions: bar entrance grow-in, plus animated filtering (fades /
// radius changes) whenever the type selection changes.
//
// All three views share ONE categorical color scale (primary type) so color is
// consistent everywhere, and everything is drawn in a single full-screen SVG
// that re-renders on resize.
// =============================================================================

// The six numeric base stats used as the parallel-coordinates axes.
const STAT_KEYS = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"];

// Canonical, shared Pokemon-type color palette (categorical encoding).
const TYPE_COLORS = {
    "Normal": "#A8A77A", "Fire": "#EE8130", "Water": "#6390F0",
    "Electric": "#F7D02C", "Grass": "#7AC74C", "Ice": "#96D9D6",
    "Fighting": "#C22E28", "Poison": "#A33EA1", "Ground": "#E2BF65",
    "Flying": "#A98FF3", "Psychic": "#F95587", "Bug": "#A6B91A",
    "Rock": "#B6A136", "Ghost": "#735797", "Dragon": "#6F35FC",
    "Dark": "#705746", "Steel": "#B7B7CE", "Fairy": "#D685AD"
};
const colorScale = d3.scaleOrdinal()
    .domain(Object.keys(TYPE_COLORS))
    .range(Object.values(TYPE_COLORS));
function colorFor(type) { return TYPE_COLORS[type] ? colorScale(type) : "#bbbbbb"; }

// ---- Interaction state (kept in module scope so it survives re-renders) ------
let DATA = [];                 // cleaned dataset
let selectedType = null;       // currently selected primary type (SELECTION), or null
let brushedKeys = null;        // Set of keys for brushed Pokemon (BRUSHING), or null
const V = {};                  // references to per-view selections/scales for cross-view updates

// Stable unique key per Pokemon (Name can repeat across forms, so add ID).
function keyOf(d) { return d.ID + "-" + d.Name + "-" + d.Form; }

// A Pokemon is "highlighted" if it passes BOTH the type selection and the brush.
function isHighlighted(d) {
    const passType = (selectedType === null) || (d.Type1 === selectedType);
    const passBrush = (brushedKeys === null) || brushedKeys.has(keyOf(d));
    return passType && passBrush;
}

// -----------------------------------------------------------------------------
// Load data once, then render and wire resize.
// -----------------------------------------------------------------------------
d3.csv("data/pokemon.csv").then(function (rawData) {
    rawData.forEach(function (d) {
        STAT_KEYS.forEach(function (k) { d[k] = +d[k]; });
        d.Total = +d.Total;
    });
    DATA = rawData.filter(function (d) {
        return d.Type1 && STAT_KEYS.every(function (k) { return isFinite(d[k]); });
    });

    render();
    window.addEventListener("resize", render);
}).catch(function (error) { console.log(error); });

// =============================================================================
// render(): clear and lay out all three views for the current window size.
// Interaction state (selectedType) is re-applied after drawing so it survives
// resizes; the brush is reset on resize since pixel extents no longer map.
// =============================================================================
function render() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // Reset the brush on (re)render so stale pixel extents don't mislead.
    brushedKeys = null;

    // Select + clear the full-screen SVG.
    const svg = d3.select("#dashboard").attr("width", width).attr("height", height);
    svg.selectAll("*").remove();

    // Dashboard title.
    svg.append("text")
        .attr("x", 24).attr("y", 28)
        .attr("font-size", "22px").attr("font-weight", "bold").attr("fill", "#222")
        .text("Pokemon Interactive Stats Dashboard");

    // How-to-interact hint so the exploration flow is discoverable.
    svg.append("text")
        .attr("x", 24).attr("y", 48)
        .attr("font-size", "13px").attr("fill", "#666")
        .text("Click a type bar to filter (click again to clear)  |  Drag a box on the scatter to brush a subset.");

    // Live status line describing the current selection/brush.
    V.status = svg.append("text")
        .attr("x", 24).attr("y", 64)
        .attr("font-size", "13px").attr("font-weight", "bold").attr("fill", "#444")
        .text("");

    // Shared wrapping legend; returns its bottom y for layout.
    const legendBottom = drawLegend(svg, width, 80);

    // Focus + context layout: left column = focus (scatter) over overview (bar);
    // right column = advanced (parallel coordinates).
    const pad = 16;
    const top = legendBottom + pad;
    const contentH = height - top - pad;
    const leftW = Math.max(340, width * 0.5);
    const rightW = Math.max(320, width - leftW - pad * 2);

    const scatterRegion = { x: pad,         y: top,                         w: leftW - pad, h: contentH * 0.58 };
    const barRegion     = { x: pad,         y: top + contentH * 0.58 + pad, w: leftW - pad, h: contentH * 0.42 - pad };
    const pcRegion      = { x: leftW + pad, y: top,                         w: rightW,      h: contentH };

    drawScatter(svg, scatterRegion);   // FOCUS  (+ brushing)
    drawBar(svg, barRegion);           // OVERVIEW (+ selection, entrance animation)
    drawParallel(svg, pcRegion);       // ADVANCED

    // Apply the current (possibly pre-existing) selection without animation.
    refresh(false);
}

// =============================================================================
// Shared, wrapping type legend. Clicking a legend entry also selects that type
// (a second selection affordance besides the bars).
// =============================================================================
function drawLegend(svg, width, startY) {
    const types = Object.keys(TYPE_COLORS);
    const itemW = 92, rowH = 18, startX = 24, maxX = width - 24;
    const legend = svg.append("g").attr("class", "legend");

    let x = startX, y = startY;
    types.forEach(function (t) {
        if (x + itemW > maxX) { x = startX; y += rowH; }
        // One group per legend entry; clickable to drive SELECTION.
        const item = legend.append("g")
            .attr("transform", "translate(" + x + "," + y + ")")
            .style("cursor", "pointer")
            .on("click", function () { toggleType(t); });

        // Color swatch for the type.
        item.append("rect").attr("width", 12).attr("height", 12).attr("rx", 2)
            .attr("fill", colorFor(t));
        // Type name label.
        item.append("text").attr("x", 16).attr("y", 10)
            .attr("font-size", "11px").attr("fill", "#333").text(t);
        x += itemW;
    });
    return y + rowH;
}

// =============================================================================
// FOCUS - Scatter plot of Attack vs. Defense, with a 2D BRUSH for selection.
// =============================================================================
function drawScatter(svg, region) {
    const margin = { top: 34, right: 16, bottom: 44, left: 52 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Container group for the scatter view.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text").attr("x", w / 2).attr("y", -16).attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Attack vs. Defense  (Focus - drag to brush)");

    // X scale (Attack) and Y scale (Defense).
    const x = d3.scaleLinear().domain([0, d3.max(DATA, d => d.Attack) * 1.05]).range([0, w]);
    const y = d3.scaleLinear().domain([0, d3.max(DATA, d => d.Defense) * 1.05]).range([h, 0]);

    // X axis.
    g.append("g").attr("transform", "translate(0," + h + ")").call(d3.axisBottom(x).ticks(6));
    // Y axis.
    g.append("g").call(d3.axisLeft(y).ticks(6));
    // X axis label.
    g.append("text").attr("x", w / 2).attr("y", h + 38).attr("text-anchor", "middle")
        .attr("font-size", "13px").attr("fill", "#444").text("Attack");
    // Y axis label.
    g.append("text").attr("transform", "rotate(-90)").attr("x", -h / 2).attr("y", -38)
        .attr("text-anchor", "middle").attr("font-size", "13px").attr("fill", "#444").text("Defense");

    // One circle per Pokemon, colored by type. Stored for cross-view refresh().
    V.circles = g.selectAll("circle.pt").data(DATA).enter().append("circle")
        .attr("class", "pt")
        .attr("cx", d => x(d.Attack))
        .attr("cy", d => y(d.Defense))
        .attr("r", 3.2)
        .attr("fill", d => colorFor(d.Type1))
        .attr("opacity", 0.65);

    // 2D BRUSH overlay (added after circles so it captures drags on top).
    // On brush, compute which points fall in the box (in pixel space) and
    // refresh the other views in real time.
    const brush = d3.brush()
        .extent([[0, 0], [w, h]])
        .on("brush end", function () {
            const sel = d3.event.selection;
            if (!sel) { brushedKeys = null; refresh(false); return; }  // cleared
            const [[x0, y0], [x1, y1]] = sel;
            brushedKeys = new Set();
            DATA.forEach(function (d) {
                const px = x(d.Attack), py = y(d.Defense);
                if (px >= x0 && px <= x1 && py >= y0 && py <= y1) brushedKeys.add(keyOf(d));
            });
            refresh(false);   // instant (continuous) update while dragging
        });
    g.append("g").attr("class", "brush").call(brush);

    // Remember scales (not strictly needed elsewhere, but handy/consistent).
    V.scatter = { x: x, y: y };
}

// =============================================================================
// OVERVIEW - Bar chart of Pokemon count per primary type.
// SELECTION: clicking a bar filters the dashboard. Bars grow in on load
// (entrance animation) and respond to selection with animated emphasis.
// =============================================================================
function drawBar(svg, region) {
    const margin = { top: 34, right: 16, bottom: 60, left: 52 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Container group for the bar view.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text").attr("x", w / 2).attr("y", -16).attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Pokemon Count by Primary Type  (Overview - click to filter)");

    // Aggregate counts per primary type, most common first.
    const counts = d3.nest().key(d => d.Type1).rollup(v => v.length).entries(DATA)
        .sort((a, b) => b.value - a.value);

    // X (band per type) and Y (count) scales.
    const x = d3.scaleBand().domain(counts.map(d => d.key)).range([0, w]).padding(0.2);
    const y = d3.scaleLinear().domain([0, d3.max(counts, d => d.value)]).nice().range([h, 0]);

    // X axis with rotated labels.
    g.append("g").attr("transform", "translate(0," + h + ")").call(d3.axisBottom(x))
        .selectAll("text").attr("transform", "rotate(-40)").attr("text-anchor", "end")
        .attr("font-size", "10px");
    // Y axis.
    g.append("g").call(d3.axisLeft(y).ticks(5));
    // Y axis label.
    g.append("text").attr("transform", "rotate(-90)").attr("x", -h / 2).attr("y", -38)
        .attr("text-anchor", "middle").attr("font-size", "13px").attr("fill", "#444")
        .text("Number of Pokemon");

    // One clickable bar per type. Stored for refresh() emphasis.
    V.bars = g.selectAll("rect.bar").data(counts).enter().append("rect")
        .attr("class", "bar")
        .attr("x", d => x(d.key))
        .attr("width", x.bandwidth())
        .attr("y", h)              // start collapsed at the baseline...
        .attr("height", 0)         // ...for the grow-in entrance animation
        .attr("fill", d => colorFor(d.key))
        .style("cursor", "pointer")
        .on("click", function (d) { toggleType(d.key); });

    // ENTRANCE ANIMATION: bars grow up to their real height with a slight
    // left-to-right stagger (a Timestep/entrance transition).
    V.bars.transition().duration(700).delay((d, i) => i * 25)
        .attr("y", d => y(d.value))
        .attr("height", d => h - y(d.value));
}

// =============================================================================
// ADVANCED - Parallel coordinates of the six base stats.
// Faint individual lines (context) under bold per-type mean lines (signal).
// Lines react to selection/brush via refresh().
// =============================================================================
function drawParallel(svg, region) {
    const margin = { top: 40, right: 30, bottom: 24, left: 30 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Container group for the parallel-coordinates view.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text").attr("x", w / 2).attr("y", -22).attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Base Stats by Type - Parallel Coordinates  (Advanced)");

    // X position per stat axis; one shared Y domain so axes are comparable.
    const x = d3.scalePoint().domain(STAT_KEYS).range([0, w]);
    const maxStat = d3.max(DATA, d => d3.max(STAT_KEYS, k => d[k]));
    const y = {};
    STAT_KEYS.forEach(k => { y[k] = d3.scaleLinear().domain([0, maxStat]).range([h, 0]); });

    // Polyline generator across the six axes for a record.
    function pathFor(d) { return d3.line()(STAT_KEYS.map(k => [x(k), y[k](d[k])])); }
    V.pathFor = pathFor;

    // Faint individual lines (one per Pokemon). Stored for refresh().
    V.indLines = g.selectAll("path.ind").data(DATA).enter().append("path")
        .attr("class", "ind")
        .attr("d", pathFor)
        .attr("fill", "none")
        .attr("stroke", d => colorFor(d.Type1))
        .attr("stroke-width", 0.6)
        .attr("opacity", 0.08);

    // Bold per-type mean profile lines. Stored for refresh().
    const typeMeans = d3.nest().key(d => d.Type1).rollup(function (v) {
        const m = {}; STAT_KEYS.forEach(k => { m[k] = d3.mean(v, d => d[k]); }); return m;
    }).entries(DATA);

    V.meanLines = g.selectAll("path.mean").data(typeMeans).enter().append("path")
        .attr("class", "mean")
        .attr("d", d => pathFor(d.value))
        .attr("fill", "none")
        .attr("stroke", d => colorFor(d.key))
        .attr("stroke-width", 2.2)
        .attr("opacity", 0.9);

    // One vertical axis per stat with a stat-name label.
    STAT_KEYS.forEach(function (k) {
        const axisG = g.append("g").attr("transform", "translate(" + x(k) + ",0)");
        axisG.call(d3.axisLeft(y[k]).ticks(5));
        axisG.append("text").attr("y", -8).attr("text-anchor", "middle")
            .attr("font-size", "12px").attr("font-weight", "bold").attr("fill", "#333").text(k);
    });

    // Caption clarifying the two line layers.
    g.append("text").attr("x", w / 2).attr("y", h + 18).attr("text-anchor", "middle")
        .attr("font-size", "11px").attr("fill", "#777")
        .text("Faint: individual Pokemon   |   Bold: per-type average profile");
}

// =============================================================================
// toggleType(): SELECTION handler. Clicking the active type clears the filter;
// clicking another type switches to it. Clears any brush, then animates.
// =============================================================================
function toggleType(type) {
    selectedType = (selectedType === type) ? null : type;
    brushedKeys = null;                          // a new type selection resets the brush
    d3.selectAll(".brush").call(d3.brush().clear); // visually clear the brush box
    refresh(true);                               // animated transition
}

// =============================================================================
// refresh(): the single place that reconciles every view with the current
// selection/brush state. When animate=true (selection changes) it uses
// transitions (animated filtering); when false (brushing / resize) it updates
// instantly for real-time feedback.
// =============================================================================
function refresh(animate) {
    const noFilter = (selectedType === null && brushedKeys === null);
    const dur = animate ? 500 : 0;

    // Scatter points: highlighted points stay vivid; others fade and shrink.
    if (V.circles) {
        V.circles.transition().duration(dur)
            .attr("opacity", d => noFilter ? 0.65 : (isHighlighted(d) ? 0.9 : 0.05))
            .attr("r", d => noFilter ? 3.2 : (isHighlighted(d) ? 3.6 : 2));
    }

    // Parallel-coordinates individual lines: highlight the current subset.
    if (V.indLines) {
        V.indLines.transition().duration(dur)
            .attr("opacity", d => noFilter ? 0.08 : (isHighlighted(d) ? 0.45 : 0.02));
    }

    // Mean lines: when a type is selected, emphasize only that type's mean.
    if (V.meanLines) {
        V.meanLines.transition().duration(dur)
            .attr("opacity", d => selectedType === null ? 0.9 : (d.key === selectedType ? 1 : 0.06))
            .attr("stroke-width", d => (selectedType !== null && d.key === selectedType) ? 3.4 : 2.2);
    }

    // Bars: emphasize the selected bar, dim the rest, add a selection outline.
    if (V.bars) {
        V.bars.transition().duration(dur)
            .attr("opacity", d => selectedType === null ? 1 : (d.key === selectedType ? 1 : 0.3));
        V.bars
            .attr("stroke", d => d.key === selectedType ? "#222" : "none")
            .attr("stroke-width", d => d.key === selectedType ? 2 : 0);
    }

    // Status line: describe the current exploration state.
    if (V.status) {
        let n = DATA.filter(isHighlighted).length;
        let msg = "Showing: " + (selectedType ? selectedType + " type" : "all types");
        if (brushedKeys !== null) msg += "  |  brushed " + n + " Pokemon";
        else if (selectedType !== null) msg += "  (" + n + " Pokemon)";
        V.status.text(msg);
    }
}

// =============================================================================
// ECS 163 - Homework 2: Pokemon Stats Dashboard (focus + context)
//
// Three coordinated views, all sharing ONE categorical color encoding (the
// Pokemon primary type), so colors mean the same thing everywhere:
//
//   1. CONTEXT / OVERVIEW : Bar chart of Pokemon count per primary type.
//                           Gives the big picture of how the roster is composed.
//   2. FOCUS              : Scatter plot of Attack vs. Defense (the detail view
//                           where individual Pokemon are inspected at full size).
//   3. ADVANCED           : Parallel-coordinates plot of all six base stats,
//                           with bold per-type MEAN lines drawn over faint
//                           individual lines to keep clutter under control.
//
// Everything is drawn into a single full-screen SVG and re-rendered on window
// resize so the layout always fits the browser without overflowing.
// =============================================================================

// The six numeric "base stats" that define a Pokemon. Used as the axes of the
// parallel-coordinates view and as the source columns we coerce to numbers.
const STAT_KEYS = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"];

// Canonical Pokemon type palette. A single shared categorical scale means the
// bar chart, scatter plot, parallel-coordinates lines, and legend are all
// color-consistent (a grading requirement).
const TYPE_COLORS = {
    "Normal": "#A8A77A", "Fire": "#EE8130", "Water": "#6390F0",
    "Electric": "#F7D02C", "Grass": "#7AC74C", "Ice": "#96D9D6",
    "Fighting": "#C22E28", "Poison": "#A33EA1", "Ground": "#E2BF65",
    "Flying": "#A98FF3", "Psychic": "#F95587", "Bug": "#A6B91A",
    "Rock": "#B6A136", "Ghost": "#735797", "Dragon": "#6F35FC",
    "Dark": "#705746", "Steel": "#B7B7CE", "Fairy": "#D685AD"
};

// d3 ordinal scale wrapping the palette above (used via colorFor()).
const colorScale = d3.scaleOrdinal()
    .domain(Object.keys(TYPE_COLORS))
    .range(Object.values(TYPE_COLORS));

// Safe color lookup: unknown/blank types fall back to grey.
function colorFor(type) {
    return TYPE_COLORS[type] ? colorScale(type) : "#bbbbbb";
}

// -----------------------------------------------------------------------------
// Load the data once, then (re)draw on load and on every resize.
// -----------------------------------------------------------------------------
d3.csv("data/pokemon.csv").then(function (rawData) {

    // Coerce the stat columns and Total from strings to numbers in place.
    rawData.forEach(function (d) {
        STAT_KEYS.forEach(function (k) { d[k] = +d[k]; });
        d.Total = +d.Total;
    });

    // Keep only rows that have a valid primary type and finite stats.
    const data = rawData.filter(function (d) {
        return d.Type1 && STAT_KEYS.every(function (k) { return isFinite(d[k]); });
    });

    // Draw immediately, then redraw whenever the window size changes so the
    // dashboard rescales and never overflows the viewport.
    render(data);
    window.addEventListener("resize", function () { render(data); });

}).catch(function (error) {
    console.log(error);
});

// =============================================================================
// render(): clears the SVG and lays out + draws all three views for the
// current window size. Called on load and on resize.
// =============================================================================
function render(data) {

    // ---- Overall canvas geometry -------------------------------------------
    const width = window.innerWidth;
    const height = window.innerHeight;

    // Select the full-screen SVG and wipe anything from a previous render so a
    // resize produces a clean redraw instead of stacking duplicate elements.
    const svg = d3.select("#dashboard")
        .attr("width", width)
        .attr("height", height);
    svg.selectAll("*").remove();

    // ---- Dashboard title (drawn once, spans the top) -----------------------
    // Main heading text for the whole dashboard.
    svg.append("text")
        .attr("x", 24)
        .attr("y", 30)
        .attr("font-size", "22px")
        .attr("font-weight", "bold")
        .attr("fill", "#222")
        .text("Pokemon Base-Stat Dashboard");

    // One-line design rationale so the dashboard is self-explanatory.
    svg.append("text")
        .attr("x", 24)
        .attr("y", 50)
        .attr("font-size", "13px")
        .attr("fill", "#666")
        .text("Exploring the Pokemon roster by primary type: composition (overview), "
            + "Attack vs. Defense trade-off (focus), and full stat profiles (advanced).");

    // ---- Shared, wrapping type legend --------------------------------------
    // Placed just under the title; reused by all three views. legendBottom tells
    // the charts where the usable plotting area begins.
    const legendBottom = drawLegend(svg, width, 64);

    // ---- Region layout (focus + context) -----------------------------------
    // Left column stacks the focus (scatter) over the context (bar) view; the
    // right column holds the wide advanced (parallel-coordinates) view.
    const pad = 16;                                  // gap between regions
    const top = legendBottom + pad;                  // first usable y
    const contentH = height - top - pad;             // height available to charts
    const leftW = Math.max(320, width * 0.5);        // left column width
    const rightW = width - leftW - pad * 2;          // right column width

    const scatterRegion = { x: pad,            y: top,                          w: leftW - pad,  h: contentH * 0.58 };
    const barRegion     = { x: pad,            y: top + contentH * 0.58 + pad,  w: leftW - pad,  h: contentH * 0.42 - pad };
    const pcRegion      = { x: leftW + pad,    y: top,                          w: rightW,       h: contentH };

    // Draw the three views into their regions.
    drawScatter(svg, data, scatterRegion);   // FOCUS
    drawBar(svg, data, barRegion);           // CONTEXT / OVERVIEW
    drawParallel(svg, data, pcRegion);       // ADVANCED
}

// =============================================================================
// Shared legend: a wrapping row of colored swatches + type names.
// Returns the y-coordinate of the bottom of the legend so callers can lay out
// the charts beneath it.
// =============================================================================
function drawLegend(svg, width, startY) {
    const types = Object.keys(TYPE_COLORS);
    const itemW = 92;          // horizontal space reserved per legend entry
    const rowH = 18;           // vertical space per legend row
    const startX = 24;
    const maxX = width - 24;

    // Group holding every legend entry.
    const legend = svg.append("g").attr("class", "legend");

    // Lay entries out left-to-right, wrapping to a new row when we run out of
    // horizontal space so the legend never overflows the window width.
    let x = startX, y = startY;
    types.forEach(function (t) {
        if (x + itemW > maxX) { x = startX; y += rowH; }   // wrap to next row

        // One <g> per type entry positioned at (x, y).
        const item = legend.append("g").attr("transform", "translate(" + x + "," + y + ")");

        // Colored swatch encoding the type's shared color.
        item.append("rect")
            .attr("width", 12).attr("height", 12)
            .attr("rx", 2)
            .attr("fill", colorFor(t));

        // Type name label next to the swatch.
        item.append("text")
            .attr("x", 16).attr("y", 10)
            .attr("font-size", "11px")
            .attr("fill", "#333")
            .text(t);

        x += itemW;
    });

    return y + rowH;   // bottom edge of the legend
}

// =============================================================================
// FOCUS VIEW - Scatter plot: Attack (x) vs. Defense (y), colored by type.
// This is the full-detail view where each Pokemon is an individual mark.
// =============================================================================
function drawScatter(svg, data, region) {
    const margin = { top: 34, right: 16, bottom: 44, left: 52 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Group for the whole scatter view, translated to its region + margins.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text")
        .attr("x", w / 2).attr("y", -16)
        .attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Attack vs. Defense  (Focus)");

    // X scale: Attack, padded slightly past the max for breathing room.
    const x = d3.scaleLinear()
        .domain([0, d3.max(data, function (d) { return d.Attack; }) * 1.05])
        .range([0, w]);

    // Y scale: Defense.
    const y = d3.scaleLinear()
        .domain([0, d3.max(data, function (d) { return d.Defense; }) * 1.05])
        .range([h, 0]);

    // X axis.
    g.append("g")
        .attr("transform", "translate(0," + h + ")")
        .call(d3.axisBottom(x).ticks(6));

    // Y axis.
    g.append("g")
        .call(d3.axisLeft(y).ticks(6));

    // X axis label.
    g.append("text")
        .attr("x", w / 2).attr("y", h + 38)
        .attr("text-anchor", "middle").attr("font-size", "13px").attr("fill", "#444")
        .text("Attack");

    // Y axis label (rotated).
    g.append("text")
        .attr("transform", "rotate(-90)")
        .attr("x", -h / 2).attr("y", -38)
        .attr("text-anchor", "middle").attr("font-size", "13px").attr("fill", "#444")
        .text("Defense");

    // One circle per Pokemon, positioned by Attack/Defense and colored by type.
    // Low opacity reduces overplotting clutter where many points overlap.
    g.selectAll("circle.pt")
        .data(data)
        .enter()
        .append("circle")
        .attr("class", "pt")
        .attr("cx", function (d) { return x(d.Attack); })
        .attr("cy", function (d) { return y(d.Defense); })
        .attr("r", 3.2)
        .attr("fill", function (d) { return colorFor(d.Type1); })
        .attr("opacity", 0.65);
}

// =============================================================================
// CONTEXT / OVERVIEW VIEW - Bar chart: number of Pokemon per primary type.
// A simplified, aggregated summary of the whole dataset.
// =============================================================================
function drawBar(svg, data, region) {
    const margin = { top: 34, right: 16, bottom: 60, left: 52 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Group for the whole bar view.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text")
        .attr("x", w / 2).attr("y", -16)
        .attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Pokemon Count by Primary Type  (Overview)");

    // Aggregate counts per primary type, sorted from most to least common.
    const counts = d3.nest()
        .key(function (d) { return d.Type1; })
        .rollup(function (v) { return v.length; })
        .entries(data)
        .sort(function (a, b) { return b.value - a.value; });

    // X scale: one band per type.
    const x = d3.scaleBand()
        .domain(counts.map(function (d) { return d.key; }))
        .range([0, w])
        .padding(0.2);

    // Y scale: count.
    const y = d3.scaleLinear()
        .domain([0, d3.max(counts, function (d) { return d.value; })])
        .nice()
        .range([h, 0]);

    // X axis with rotated labels so type names don't overlap.
    g.append("g")
        .attr("transform", "translate(0," + h + ")")
        .call(d3.axisBottom(x))
        .selectAll("text")
        .attr("transform", "rotate(-40)")
        .attr("text-anchor", "end")
        .attr("font-size", "10px");

    // Y axis.
    g.append("g")
        .call(d3.axisLeft(y).ticks(5));

    // Y axis label.
    g.append("text")
        .attr("transform", "rotate(-90)")
        .attr("x", -h / 2).attr("y", -38)
        .attr("text-anchor", "middle").attr("font-size", "13px").attr("fill", "#444")
        .text("Number of Pokemon");

    // One bar per type, colored with the shared type color.
    g.selectAll("rect.bar")
        .data(counts)
        .enter()
        .append("rect")
        .attr("class", "bar")
        .attr("x", function (d) { return x(d.key); })
        .attr("y", function (d) { return y(d.value); })
        .attr("width", x.bandwidth())
        .attr("height", function (d) { return h - y(d.value); })
        .attr("fill", function (d) { return colorFor(d.key); });
}

// =============================================================================
// ADVANCED VIEW - Parallel coordinates of the six base stats.
// Clutter control: ~1000 faint individual lines provide context, while one
// bold line per type (the per-type mean profile) carries the readable signal.
// =============================================================================
function drawParallel(svg, data, region) {
    const margin = { top: 40, right: 30, bottom: 24, left: 30 };
    const w = region.w - margin.left - margin.right;
    const h = region.h - margin.top - margin.bottom;

    // Group for the whole parallel-coordinates view.
    const g = svg.append("g")
        .attr("transform", "translate(" + (region.x + margin.left) + "," + (region.y + margin.top) + ")");

    // View title.
    g.append("text")
        .attr("x", w / 2).attr("y", -22)
        .attr("text-anchor", "middle")
        .attr("font-size", "15px").attr("font-weight", "bold").attr("fill", "#333")
        .text("Base Stats by Type - Parallel Coordinates  (Advanced)");

    // X position of each stat axis, evenly spread across the width.
    const x = d3.scalePoint()
        .domain(STAT_KEYS)
        .range([0, w]);

    // One independent y-scale per stat, all sharing a common [0, maxStat]
    // domain so heights are directly comparable across axes.
    const maxStat = d3.max(data, function (d) {
        return d3.max(STAT_KEYS, function (k) { return d[k]; });
    });
    const y = {};
    STAT_KEYS.forEach(function (k) {
        y[k] = d3.scaleLinear().domain([0, maxStat]).range([h, 0]);
    });

    // Build the polyline for one record across all six stat axes.
    function pathFor(d) {
        return d3.line()(STAT_KEYS.map(function (k) { return [x(k), y[k](d[k])]; }));
    }

    // Faint individual lines: one per Pokemon, colored by type. Very low opacity
    // keeps the ~1000 overlapping lines from becoming an unreadable hairball.
    g.selectAll("path.ind")
        .data(data)
        .enter()
        .append("path")
        .attr("class", "ind")
        .attr("d", pathFor)
        .attr("fill", "none")
        .attr("stroke", function (d) { return colorFor(d.Type1); })
        .attr("stroke-width", 0.6)
        .attr("opacity", 0.08);

    // Per-type MEAN profile: average each stat within a type, then draw one bold
    // line per type. These foreground lines are the readable takeaway.
    const typeMeans = d3.nest()
        .key(function (d) { return d.Type1; })
        .rollup(function (v) {
            const m = {};
            STAT_KEYS.forEach(function (k) { m[k] = d3.mean(v, function (d) { return d[k]; }); });
            return m;
        })
        .entries(data);

    // One bold path per type mean.
    g.selectAll("path.mean")
        .data(typeMeans)
        .enter()
        .append("path")
        .attr("class", "mean")
        .attr("d", function (d) { return pathFor(d.value); })
        .attr("fill", "none")
        .attr("stroke", function (d) { return colorFor(d.key); })
        .attr("stroke-width", 2.2)
        .attr("opacity", 0.9);

    // One vertical axis per stat, each with its own scale and a stat-name label.
    STAT_KEYS.forEach(function (k) {
        // Axis group positioned at this stat's x location.
        const axisG = g.append("g")
            .attr("transform", "translate(" + x(k) + ",0)");

        // The vertical axis itself.
        axisG.call(d3.axisLeft(y[k]).ticks(5));

        // Stat name label above each axis.
        axisG.append("text")
            .attr("y", -8)
            .attr("text-anchor", "middle")
            .attr("font-size", "12px").attr("font-weight", "bold").attr("fill", "#333")
            .text(k);
    });

    // Small caption clarifying the two line layers (faint = individuals,
    // bold = per-type averages) so the encoding is self-explanatory.
    g.append("text")
        .attr("x", w / 2).attr("y", h + 18)
        .attr("text-anchor", "middle")
        .attr("font-size", "11px").attr("fill", "#777")
        .text("Faint lines: individual Pokemon   |   Bold lines: per-type average profile");
}

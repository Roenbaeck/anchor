// Compact a snapshot in world coordinates. Nothing in the model moves until the caller accepts the finished plan.
const point = n => ({ x: n.xPosition, y: n.yPosition });
const mix = (a, b, t) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
const box = (a, b = a) => [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const shift = (r, x, y) => [r[0] + x, r[1] + y, r[2] + x, r[3] + y];
const pad = (r, d) => [r[0] - d, r[1] - d, r[2] + d, r[3] + d];
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
function ink(element, x = 0, y = 0) {
    const r = element.getBBox();
    return [x + r.x, y + r.y, x + r.x + r.width, y + r.y + r.height];
}

// Each short piece is contained in the hull of its three points, even at a tight bend.
function cover(a, c, b, visit, depth = 0) {
    const r = union(box(a, b), box(c));
    if(depth === 6 || Math.max(r[2] - r[0], r[3] - r[1]) <= 24) return visit(r);
    const l = mix(a, c, 0.5), h = mix(c, b, 0.5), m = mix(l, h, 0.5);
    return cover(a, l, m, visit, depth + 1) || cover(m, h, b, visit, depth + 1);
}

// A one-axis index for short curve pieces and glyphs. Unusually long items are kept once, not in every bin.
function obstacles() {
    const bins = new Map(), wide = [];
    return {
        add(owner, r) {
            const lo = Math.floor(r[0] / 64), hi = Math.floor(r[2] / 64), item = { owner, r };
            if(hi - lo > 32 || !Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) { wide.push(item); return; }
            for(let i = lo; i <= hi; i++) {
                if(!bins.has(i)) bins.set(i, []);
                bins.get(i).push(item);
            }
        },
        blocked(r, except) {
            const hit = o => !except.has(o.owner) && overlaps(o.r, r);
            if(wide.some(hit)) return true;
            const lo = Math.floor(r[0] / 64), hi = Math.floor(r[2] / 64);
            if(hi - lo > 32 || !Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) {
                for(const items of bins.values()) if(items.some(hit)) return true;
            }
            else for(let i = lo; i <= hi; i++) if(bins.has(i) && bins.get(i).some(hit)) return true;
            return false;
        }
    };
}

// Close only empty bands. An edge's span contains both endpoints AND the control, so all three translate together.
// The same holds for a key route and its stops. Leave the space between two fixed bands under the user's control.
function closeGaps(items, axis, spacing) {
    const sorted = items.slice().sort((a, b) => a.bounds[axis] - b.bounds[axis]), bands = [];
    for(const item of sorted) {
        const lo = item.bounds[axis], hi = item.bounds[axis + 2];
        let band = bands[bands.length - 1];
        if(!band || lo > band.hi + spacing) {
            band = { lo, hi, fixed: false, items: [], offset: 0 };
            bands.push(band);
        }
        band.hi = Math.max(band.hi, hi);
        band.fixed = band.fixed || (item.node && item.node.fixed);
        band.items.push(item);
    }
    if(bands.length < 2) return;
    let first = bands.findIndex(b => b.fixed), last = first;
    if(first < 0) first = last = 0;
    else for(let i = first + 1; i < bands.length; i++) if(bands[i].fixed) last = i;
    for(let i = first - 1; i >= 0; i--)
        bands[i].offset = bands[i + 1].lo + bands[i + 1].offset - spacing - bands[i].hi;
    for(let i = last + 1; i < bands.length; i++)
        bands[i].offset = bands[i - 1].hi + bands[i - 1].offset + spacing - bands[i].lo;
    const center = bands[first].fixed ? 0 : -bands[bands.length - 1].offset / 2;
    for(const band of bands) for(const item of band.items) if(item.node)
        item.position[axis === 0 ? 'x' : 'y'] += center + band.offset;
}

export function* compactLayout(model, layers) {
    const items = [], byNode = new Map(), protectedNodes = new Set(), occupied = obstacles();
    let extent = null;
    for(const component of model.components) {
        const n = component.node, p = point(n), item = { node: n, position: p, bounds: box(p), glyphs: [] };
        items.push(item);
        byNode.set(n, item);
        if(n.type === NodeType.EDGE)
            item.bounds = union(item.bounds, box(point(n.node), point(n.otherNode)));
        if(!n.visible) { yield; continue; }
        const svg = component.view.svg;
        if(svg.graphicsElement) {
            const center = n.type === NodeType.EDGE ? component.curvePoint() : p;
            item.glyphs.push(pad(ink(svg.graphicsElement, center.x, center.y), 2));
        }
        if(svg.nameElement && svg.nameElement.isConnected && svg.nameElement.parentNode === layers.names) {
            item.nameIndex = item.glyphs.length;
            item.glyphs.push(pad(ink(svg.nameElement), 2));
        }
        for(const r of item.glyphs) {
            occupied.add(n, r);
            item.bounds = union(item.bounds, r);
            extent = extent ? union(extent, r) : r;
        }
        if(n.type === NodeType.EDGE) {
            const a = point(n.node), b = point(n.otherNode), radius = (parseFloat(svg.pathElement.style.strokeWidth) || 1) / 2;
            cover(a, p, b, r => occupied.add(n, pad(r, radius)));
            item.radius = radius;
            item.bounds = pad(item.bounds, radius);
        }
        else item.controlSumX = n.edges.reduce((x, e) => x + e.xPosition, 0);
        yield;
    }
    for(const route of Object.values(model.routes)) {
        if(!route.start) continue;
        const start = point(route.start.node), shown = route.svgKeyRoute && route.svgKeyRoute.isConnected;
        let r = box(start), previous = start, branch;
        protectedNodes.add(route.start.node);
        for(const stop of model.orderedRouteStops(route)) if(stop.component) {
            const end = point(stop.component.node);
            protectedNodes.add(stop.component.node);
            if(stop.branch !== branch) previous = start;
            if(shown) cover(previous, mix(previous, end, 0.5), end, part => occupied.add(route, pad(part, 21)));
            previous = end;
            branch = stop.branch;
            r = union(r, box(end));
        }
        if(shown) {
            r = pad(r, 21);
            if(route.svgKeyRouteText) {
                const text = ink(route.svgKeyRouteText);
                r = union(r, text);
                occupied.add(route, text);
            }
        }
        items.push({ bounds: r });
        yield;
    }
    for(const component of model.components) {
        yield;
        const leaf = component.node;
        if(leaf.type === NodeType.EDGE || leaf.edges.length !== 1 || !leaf.visible || leaf.fixed || protectedNodes.has(leaf)) continue;
        const edge = leaf.edges[0], edgeItem = byNode.get(edge);
        if(!edge.visible || edge.fixed || protectedNodes.has(edge)) continue;
        const owner = edge.node === leaf ? edge.otherNode : edge.node;
        if(!owner.visible || owner.edges.length === 1) continue;
        const a = point(owner), c = point(edge), b = point(leaf), leafItem = byNode.get(leaf);
        const ignore = new Set([leaf, edge]);
        const ownerItem = byNode.get(owner), sum = ownerItem.controlSumX;
        const oldBubble = mix(mix(a, c, 0.5), mix(c, b, 0.5), 0.5);
        for(const t of [0.55, 0.7, 0.85]) {
            // De Casteljau: A,Q,P is precisely the old quadratic from A up to t. No new crossing is possible.
            const q = mix(a, c, t), p = mix(q, mix(c, b, t), t);
            if(Math.hypot(p.x - a.x, p.y - a.y) < 1.5 * LayoutEngine.normalDistance) continue;
            // A side change would move a name we did not clearance-test.
            if((p.x < q.x) !== (b.x < c.x) || (q.x * 2 < p.x + a.x) !== (c.x * 2 < b.x + a.x) ||
                (owner.xPosition * owner.edges.length < sum) !== (owner.xPosition * owner.edges.length < sum + q.x - c.x)) continue;
            const glyphs = leafItem.glyphs.map(r => shift(r, p.x - b.x, p.y - b.y));
            const bubble = mix(mix(a, q, 0.5), mix(q, p, 0.5), 0.5);
            const edgeGlyphs = edgeItem.glyphs.map(r => shift(r, bubble.x - oldBubble.x, bubble.y - oldBubble.y));
            const blocked = r => r[0] < extent[0] || r[1] < extent[1] || r[2] > extent[2] || r[3] > extent[3] || occupied.blocked(r, ignore);
            if(!extent || glyphs.some(blocked) || edgeGlyphs.some(blocked) || glyphs.some(r => edgeGlyphs.some(s => overlaps(r, s)))) continue;
            // The curve must meet its own symbols, but it need not run through either of their names.
            const names = [glyphs[leafItem.nameIndex], edgeGlyphs[edgeItem.nameIndex]].filter(Boolean).map(r => pad(r, edgeItem.radius));
            if(names.length && cover(a, q, p, part => names.some(r => overlaps(part, r)))) continue;
            leafItem.position = p;
            leafItem.bounds = glyphs.reduce(union, box(p));
            edgeItem.position = q;
            edgeItem.bounds = edgeGlyphs.reduce(union, pad(union(box(a, p), box(q)), edgeItem.radius));
            ownerItem.controlSumX += q.x - c.x;
            for(const r of glyphs) occupied.add(leaf, r);
            for(const r of edgeGlyphs) occupied.add(edge, r);
            break;
        }
    }
    closeGaps(items, 0, LayoutEngine.normalDistance);
    closeGaps(items, 1, LayoutEngine.normalDistance);
    return items.filter(i => i.node && (i.node.xPosition !== i.position.x || i.node.yPosition !== i.position.y));
}

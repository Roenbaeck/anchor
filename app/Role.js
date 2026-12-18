// Role: a role: the edge between a tie or a nexus and what takes part in it.
import { UniqueIdentity } from './UniqueIdentity.js';
import { Editables } from './Editables.js';
import { Component } from './Component.js';
import { Placement } from './Placement.js';
export function Role(component, otherComponent, identifier, element) {
    this.id = UniqueIdentity.nextId();
    var node = component.node;
    var otherNode = otherComponent.node;
    // call the parent constructor
    Component.call(this, new Edge(this.id, node, otherNode));
    const layout = element && Placement.layoutOf(element);
    const bend = layout && layout.getAttribute(bendField(element, this.node));
    if(bend != null) {
        const pair = bend.trim().split(/\s+/).map(Number);
        const x = this.node.xPosition + pair[0], y = this.node.yPosition + pair[1];
        if(pair.length === 2 && Number.isFinite(x) && Number.isFinite(y)) {
            this.node.xPosition = this.node.controlPoint.xPosition = x;
            this.node.yPosition = this.node.controlPoint.yPosition = y;
        }
        else console.warn('[Role] Ignored invalid layout bend:', bend);
    }
    this.role = '?' + this.id;
    this.component = component;
    this.otherComponent = otherComponent;
    this.identifier = identifier;
    this.keys = [];
    this.tied = (node.type === NodeType.TIE || otherNode.type === NodeType.TIE) ||
               (node.type === NodeType.NEXUS && otherNode.type === NodeType.ANCHOR) ||
               (node.type === NodeType.ANCHOR && otherNode.type === NodeType.NEXUS) ||
               (node.type === NodeType.NEXUS && otherNode.type === NodeType.KNOT) ||
               (node.type === NodeType.KNOT && otherNode.type === NodeType.NEXUS);
    this.chronicable = ((node.type === NodeType.ATTRIBUTE && otherNode.type === NodeType.NEXUS) ||
                          (node.type === NodeType.NEXUS && otherNode.type === NodeType.ATTRIBUTE)) &&
                         !component.historized;
    if(this.chronicable) {
        this.editables.push(Editables.chronicleEdit);
    } else {
        this.editables.push(Editables.roleEdit, Editables.coloringEdit);
        this.operations.push('toggleIdentifier');
    }
    this.operations.push('addToKey', 'removeFromKey', 'createKey');
    // Remove historization toggle for Attribute–Nexus edges (attributes on events are immutable)
    if((node.type === NodeType.ATTRIBUTE && otherNode.type === NodeType.NEXUS) ||
       (node.type === NodeType.NEXUS && otherNode.type === NodeType.ATTRIBUTE)) {
        var thIdx = this.component.operations ? this.component.operations.indexOf('toggleHistorized') : -1;
        if(thIdx >= 0) this.component.operations.splice(thIdx, 1);
    }
    // Remove makeFirstRole if this edge does not involve an actual tie (ordering only affects tie naming)
    if(node.type !== NodeType.TIE && otherNode.type !== NodeType.TIE) {
        var mfrIdx = this.operations.indexOf('makeFirstRole');
        if(mfrIdx >= 0) this.operations.splice(mfrIdx, 1);
    } else {
        this.operations.push('makeFirstRole', 'makeTieKey');
    }
    // Enforce identifier=false for direct Nexus-Anchor and Nexus-Knot roles (both directions)
    var directNexus = (node.type === NodeType.NEXUS && (otherNode.type === NodeType.ANCHOR || otherNode.type === NodeType.KNOT)) ||
                      (otherNode.type === NodeType.NEXUS && (node.type === NodeType.ANCHOR || node.type === NodeType.KNOT));
    if(directNexus) {
        this.identifier = false;
        // Remove toggleIdentifier operation if present
        var idx = this.operations.indexOf('toggleIdentifier');
        if(idx >= 0) this.operations.splice(idx, 1);
    }
    this.attachView();
    if(this.tied)
        this.setNameable(true);
    else if(this.chronicable)
        this.setNameable(false);
    this.postCreationInitialization();
}
// Explicit roles have their own layout; the implicit owner and knot links share their attribute's (or identifier's).
function bendField(element, edge) {
    if(element.nodeName === 'attribute' || element.nodeName === 'identifier')
        return edge.otherNode.type === NodeType.KNOT ? 'knotBend' : 'ownerBend';
    return 'bend';
}
Role.writeBend = function(edge, element, schema) {
    const dx = +(edge.xPosition - (edge.node.xPosition + edge.otherNode.xPosition) / 2).toFixed(2);
    const dy = +(edge.yPosition - (edge.node.yPosition + edge.otherNode.yPosition) / 2).toFixed(2);
    if(dx === 0 && dy === 0) return;
    let layout = Placement.layoutOf(element);
    if(!layout) layout = element.appendChild(schema.createElement('layout'));
    layout.setAttribute(bendField(element, edge), dx + ' ' + dy);
};
Role.prototype = {
    role: '',
    component: null,
    otherComponent: null,
    controlPoint: null,
    identifier: true,
    coloring: '#000000',
    tied: false,
    keys: null,
    // the tie that the role is of, or null for a role of a nexus, an attribute or an identifier
    tie: function() {
        if(this.node.node.type === NodeType.TIE) return this.component;
        if(this.node.otherNode.type === NodeType.TIE) return this.otherComponent;
        return null;
    },
    setIdentifier: function(identifier) {
        this.identifier = identifier;
        if(this.view)
            this.view.setIdentifier(identifier);
    },
    setColoring: function(coloring) {
        this.coloring = coloring;
        if(this.view)
            this.view.setColoring(coloring);
    },
    isInteractive: function() {
        return this.tied || this.chronicable;
    },
    isDraggable: function() {
        return false;
    },
    // edges never fixate
    setFixed: function(fixed) {
        this.fixed = false;
    },
    contextualName: function() {
        var name = this.toString();
        if(this.postfixes.length > 0) 
            name += ' [' + this.postfixes.join(', ') + ']'; 
        return name;
    },
    toString: function() {
        return this.role;
    },
    // The point of the edge that lies ON the drawn curve. The curve is a quadratic Bezier, M start Q control end,
    // and it only passes through its control point when it is straight; at t = 1/2 it passes through
    // (start + 2 * control + end) / 4. The bubble and the role name are placed here, not at the control point,
    // since the control point (the edge's node in the layout) is off the curve whenever the edge is bent,
    // by half its distance from the middle of the chord, and most of all while the layout is moving.
    curvePoint: function() {
        var edge = this.node;
        return {
            x: (edge.node.xPosition + 2 * edge.xPosition + edge.otherNode.xPosition) / 4,
            y: (edge.node.yPosition + 2 * edge.yPosition + edge.otherNode.yPosition) / 4
        };
    }
};

// inheritance
Object.setPrototypeOf(Role.prototype, Component.prototype);

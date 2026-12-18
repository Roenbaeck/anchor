// Tie: a tie.
import { Model } from './Model.js';
import { UniqueIdentity } from './UniqueIdentity.js';
import { Editables } from './Editables.js';
import { Component } from './Component.js';
import { Role } from './Role.js';
export function Tie(x, y, historized) {
    this.id = UniqueIdentity.nextId();
    // call the parent constructor
    Component.call(this, new Node(this.id, x, y, NodeType.TIE));
    this.historized = historized;
    this.deletable = Defaults.deletability === 'true';
    this.restatable = Defaults.restatability === 'true';
    this.idempotent = Defaults.idempotency === 'true';
    this.assertive = Defaults.assertiveness === 'true';
    this.editables.push(Editables.encapsulationEdit);
    this.editables.push(Editables.positIdentityEdit);
    this.editables.push(Editables.positGeneratorEdit);
    this.editables.push(Editables.assertivenessEdit);
    this.editables.push(Editables.deletabilityEdit);
    this.editables.push(Editables.idempotencyEdit);
    this.editables.push(Editables.tieConstraintsEdit);
    this.constraints = [];
    this.positIdentity = Defaults.positIdentity;
    this.positGenerator = Defaults.positGenerator === 'true';
    this.operations.push('toggleHistorized','addKnot','addAnchor');
    this.encapsulation = Defaults.encapsulation;
    var ref = historized ? '#tie_historized' : '#tie';
    // how it looks, for its view
    this.look = { ref: ref, xOffset: 2, yOffset: 2, navComponent: true };
    this.attachView();
    this.setNameable(true);
    this.postCreationInitialization();
}
Tie.prototype = {
    changingRange: Defaults.changingRange,
    historized: false,
    deletable: false,
    restatable: true,
    idempotent: false,
    assertive: true,
    positIdentity: '',
    positGenerator: true,
    encapsulation: Defaults.encapsulation,
    constraints: null,
    isInteractive: function() {
        return true;
    },
    isDraggable: function() {
        return true;
    },
    setFirstRole: function(role) {
        this.node.edges.splice(this.node.edges.indexOf(role.node), 1);
        this.node.edges.splice(0, 0, role.node);
    },
    checkIdentifiers: function() {
        if(this.historized) {
            var outside = 0, inside = 0;
            for(var i = 0; i < this.node.edges.length; i++) {
                outside += Model.nodeToComponent(this.node.edges[i]).identifier ? 0 : 1;
                inside += Model.nodeToComponent(this.node.edges[i]).identifier ? 1 : 0;
            }
            if(outside > 1)
                alert("The tie " + this + " has " + outside +
                        " roles outside the identifier, which is not recommended for a historized tie. " +
                        "In order to determine what changes over time leaving exactly one role outside the " +
                        "identifier is recommended.");
            else if (outside === 0 && inside > 0)
                alert("The tie " + this +
                        " has no role outside the identifier, which is not recommended for a historized tie. " +
                        "If you want a many-to-many relationship then gaps in the timeline needs to be " +
                        "modeled explicitly using a knotted tie.");
        }
    },
    isConforming: function() {
        var edge, otherEdge, role, otherRole, component, otherComponent;
        var i, j, identical, relation, related;
        var relations = Object.create(null);
        // check that no roles are identical in the tie
        for(i = 0; edge = this.node.edges[i]; i++) {
            for(j = 0; otherEdge = this.node.edges[j]; j++) {
                role = Model.nodeToComponent(edge);
                otherRole = Model.nodeToComponent(otherEdge);
                if(i !== j && role.role === otherRole.role) {
                    component = Model.nodeToComponent(
                                    edge.node === this.node ? edge.otherNode : edge.node
                    );
                    otherComponent = Model.nodeToComponent(
                                    otherEdge.node === this.node ? otherEdge.otherNode : otherEdge.node)
                    ;
                    if(component.mnemonic === otherComponent.mnemonic)
                        return !confirm("The roles named '" + role.role + "' for '" +
                                component + "' cannot be identical in this tie. " +
                                "Please give the roles different and distinguishing names.");
                }
            }
        }
        // build the relations lookup
        for(i = 0; edge = this.node.edges[i]; i++) {
            related = Model.nodeToComponent(edge.node === this.node ? edge.otherNode : edge.node);
            role = Model.nodeToComponent(edge);
            relation = role.role + "_" + related.mnemonic;
            relations[relation] = true;
        }
        // then find all other ties of the same cardinality
        for(i = 0; component = Model.components[i]; i++) {
            if(component.node.type === NodeType.TIE && component !== this &&
                    component.node.edges.length === this.node.edges.length) {
                identical = true;
                for(j = 0; edge = component.node.edges[j]; j++) {
                    related = Model.nodeToComponent(edge.node === component.node ? edge.otherNode : edge.node);
                    role = Model.nodeToComponent(edge);
                    relation = role.role + "_" + related.mnemonic;
                    identical &= relations[relation];
                    if(relations[relation]) delete relations[relation]; // so that it cannot be matched twice
                }
                if(identical) {
                    return !confirm("This tie will become identical to the already existing tie named " +
                            component + ". Please rename the role.");
                }
            }
        }
        return true;
    },
    setHistorized: function(historized) {
        var index = this.editables.indexOf(Editables.changingRangeEdit);
        if(historized && index < 0)
            this.editables.push(Editables.changingRangeEdit);
        else if (!historized && index >= 0)
            this.editables.splice(index, 1);
        index = this.editables.indexOf(Editables.restatabilityEdit);
        if(historized && index < 0) 
            this.editables.push(Editables.restatabilityEdit);
        else if (!historized && index >= 0)
            this.editables.splice(index, 1);
        if(this.changingRange === '')
            this.changingRange = Defaults.changingRange;
        var ref = historized ? '#tie_historized' : '#tie';
        this.setShape(ref);
        this.historized = historized;
    },
    getHistorized: function() {
        return this.historized;
    },
    setKnotted: function(knotted) {
        this.knotted = knotted;
    },
    getKnotted: function() {
        return this.knotted;
    },
    // CONSTRAINTS on the tie besides its identifiers (docs/CONSTRAINTS.md): each { rule, description, metadata }, the rule kept
    // as it is written, so that a rule with a mistake, or of a form of a later version, is kept too
    roles: function() {
        return this.node.edges.map(function(edge) { return Model.nodeToComponent(edge); }).filter(Boolean);
    },
    // what is at the other end of a role, and the role, as a reader says it: "LE teaches"
    roleLabel: function(role) {
        var end = role.component === this ? role.otherComponent : role.component;
        return (end && end.mnemonic ? end.mnemonic + ' ' : '') + role.role;
    },
    // the roles as ModelCheck reads them
    constraintRoles: function() {
        var self = this;
        return this.roles().map(function(role) {
            var end = role.component === self ? role.otherComponent : role.component;
            return { type: (end && end.mnemonic) || '', name: role.role, identifier: !!role.identifier,
                entity: !!end && end.node.type !== NodeType.KNOT };
        });
    },
    // what each constraint says, and its problems and hints (ModelCheck.constraints.of), or those of other rules in their place
    readConstraints: function(rules) {
        if(typeof ModelCheck === 'undefined') return [];
        return ModelCheck.constraints.of(this.constraintRoles(),
            rules || this.constraints.map(function(said) { return said.rule; }), this.historized);
    },
    setConstraints: function(constraints) {
        this.constraints = constraints;
        if(this.view && this.view.setBadge) this.view.setBadge(constraints.length);
    },
    addConstraint: function(rule) {
        this.setConstraints(this.constraints.concat([{ rule: rule, description: '', metadata: null }]));
    },
    // how a rule names a role: by its name, or by its type and its name when another role of the tie has the name too
    ruleName: function(role) {
        var named = this.roles().filter(function(other) { return other.role === role.role; });
        return named.length > 1 ? this.roleLabel(role) : role.role;
    },
    // the rule that makes roles of the tie a key: {({teaches, at}, 1, *), (in, 1, 1)}, the roles in the order of the tie
    keyRule: function(roles) {
        var self = this, own = this.roles();
        var term = function(list, least, most) {
            var names = list.map(function(role) { return self.ruleName(role); });
            return '(' + (names.length > 1 ? '{' + names.join(', ') + '}' : names[0]) + ', ' + least + ', ' + most + ')';
        };
        return '{' + term(own.filter(function(role) { return roles.indexOf(role) >= 0; }), 1, '*') + ', ' +
            term(own.filter(function(role) { return roles.indexOf(role) < 0; }), 1, 1) + '}';
    },
    // why roles cannot be made a key of the tie, or null if they can: they are some of its roles, and the key says something
    // that the identifiers and the other constraints do not
    keyRefusal: function(roles) {
        var own = this.roles();
        if(!roles.length || roles.some(function(role) { return own.indexOf(role) < 0; }))
            return 'the roles are not all of this tie';
        if(roles.length >= own.length)
            return 'all the roles of a tie are a key already';
        var read = this.readConstraints(this.constraints.map(function(said) { return said.rule; }).concat([this.keyRule(roles)]));
        var key = read[read.length - 1];
        if(!key) return null;
        var refusal = key.problems[0] || key.hints.filter(function(hint) { return /^says nothing more/.test(hint); })[0];
        return refusal ? 'the key ' + refusal : null;
    },
    // a role that is renamed is renamed in the rules, where a word after a symbol or a space is a name (the first word of a
    // rule is the kind of a form of a later version, never a role); when another role of the tie has the name too, only where
    // the rule says the type before it
    renameRole: function(role, to) {
        var from = role.role;
        if(!from || !to || from === to || !this.constraints.length) return;
        var quote = function(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
        var end = role.component === this ? role.otherComponent : role.component;
        var shared = this.roles().some(function(other) { return other !== role && other.role === from; });
        var before = shared ? '([\\s{}(),]' + quote((end && end.mnemonic) || '') + '\\s+)' : '([\\s{}(),])';
        var name = new RegExp(before + quote(from) + '(?=$|[\\s{}(),])', 'g');
        this.constraints.forEach(function(said) {
            said.rule = said.rule.replace(name, function(all, start) { return start + to; });
        });
    },
    fromXML: function(element) {
        var x, y, fixed, i, layout;
        for(i = 0; i < element.childNodes.length; i++)
            if(element.childNodes.item(i).nodeName === 'layout')
                layout = element.childNodes.item(i);
        if(layout) {
            x = layout.getAttribute("x");
            y = layout.getAttribute("y");
            fixed = layout.getAttribute("fixed");
        }
        x = x ? Number(x) : Math.random() * window.innerWidth;
        y = y ? Number(y) : Math.random() * window.innerHeight;
        fixed = fixed ? fixed === 'true' : false;
        var metadata;
        var capsule = Defaults.encapsulation;
        var deletable = Defaults.deletability === 'true';
        var restatable = Defaults.restatability === 'true';
        var idempotent = Defaults.idempotency === 'true';
        var assertive = Defaults.assertiveness === 'true';
        var generator = Defaults.positGenerator === 'true';
        for(i = 0; i < element.childNodes.length; i++)
            if(element.childNodes.item(i).nodeName === 'metadata')
                metadata = element.childNodes.item(i);
        if(metadata) {
            capsule = metadata.getAttribute("capsule") || capsule;
            var _deletable = metadata.getAttribute("deletable");
            deletable = _deletable ? _deletable === 'true' : deletable;
            var _restatable = metadata.getAttribute("restatable") || metadata.getAttribute("restatements");
            restatable = _restatable ? _restatable === 'true' : restatable;
            var _idempotent = metadata.getAttribute("idempotent");
            idempotent = _idempotent ? _idempotent === 'true' : idempotent;
            var _generator = metadata.getAttribute("generator");
            generator = _generator ? _generator === 'true' : generator;
            var _assertive = metadata.getAttribute("assertive");
            assertive = _assertive ? _assertive === 'true' : assertive;
        }
        var description;
        for(i = 0; i < element.childNodes.length; i++)
            if(element.childNodes.item(i).nodeName === 'description')
                description = element.childNodes.item(i);
        var changingRange = element.getAttribute("timeRange") || '';
        var historized = changingRange ? true : false;
        var identity = element.getAttribute("identity") || Defaults.positIdentity;
        var tie = new Tie(x, y, historized);
        tie.setFixed(fixed);
        tie.setHistorized(historized);
        tie.changingRange = changingRange;
        tie.encapsulation = capsule;
        tie.deletable = deletable;
        tie.restatable = restatable;
        tie.idempotent = idempotent;
        tie.assertive = assertive;
        tie.positIdentity = identity;
        tie.positGenerator = generator;
        tie.description = (description && description.firstChild) ? description.firstChild.nodeValue : '';
        var grandparent = element.parentNode.parentNode;
        // unified role elements
        var unifiedRoles = element.getElementsByTagName('role');
        if(unifiedRoles && unifiedRoles.length > 0) {
            // Infer classification: if mnemonic in knot lookup -> knot; else if in anchor or nexus lookup -> entity
            var anchorLookup2 = Model.getLookup('entity'); // extended to include nexus mnemonics earlier
            var knotLookup2 = Model.getLookup('knot');
            // Build refs arrays for parseRoles calls
            var anchorRefList2 = grandparent.getElementsByTagName('anchor');
            var nexusRefList2 = grandparent.getElementsByTagName('nexus');
            var knotRefList2 = grandparent.getElementsByTagName('knot');
            var combined2 = [];
            for(var c2 = 0; c2 < anchorRefList2.length; c2++) combined2.push(anchorRefList2[c2]);
            for(var n2 = 0; n2 < nexusRefList2.length; n2++) combined2.push(nexusRefList2[n2]);
            var entityRoles = [];
            var knotRolesNew = [];
            for(var ur = 0; ur < unifiedRoles.length; ur++) {
                var tMnemonic = unifiedRoles[ur].getAttribute('type');
                if(knotLookup2 && knotLookup2[tMnemonic]) knotRolesNew.push(unifiedRoles[ur]);
                else entityRoles.push(unifiedRoles[ur]);
            }
            if(entityRoles.length > 0) this.parseRoles(tie, entityRoles, anchorLookup2, combined2);
            if(knotRolesNew.length > 0) this.parseRoles(tie, knotRolesNew, knotLookup2, knotRefList2);
        }
        else { // legacy anchorRole/knotRole
            var anchorRoles = element.getElementsByTagName("anchorRole");
            if(anchorRoles && anchorRoles.length > 0) {
                // Combine anchors and nexuses for lookup resolution
                var anchorRefList = grandparent.getElementsByTagName("anchor");
                var nexusRefList = grandparent.getElementsByTagName("nexus");
                // Build a temporary NodeList-like array merging both
                var combined = [];
                for(var c = 0; c < anchorRefList.length; c++) combined.push(anchorRefList[c]);
                for(var n = 0; n < nexusRefList.length; n++) combined.push(nexusRefList[n]);
                // Reuse the entity lookup (anchors + nexuses)
                this.parseRoles(
                    tie,
                    anchorRoles,
                    Model.getLookup('entity'),
                    combined
                );
            }
            var knotRoles = element.getElementsByTagName("knotRole");
            if(knotRoles && knotRoles.length > 0)
                this.parseRoles(
                        tie,
                        knotRoles, 
                        Model.getLookup('knot'), 
                        grandparent.getElementsByTagName("knot")
                );
        }
        // the constraints (docs/CONSTRAINTS.md), with their descriptions and metadata, as they are written
        var constraints = [];
        for(i = 0; i < element.childNodes.length; i++) {
            var child = element.childNodes.item(i);
            if(child.nodeName !== 'constraint') continue;
            var said = { rule: child.getAttribute('rule') || '', description: '', metadata: null };
            for(var cp = 0; cp < child.childNodes.length; cp++) {
                var part = child.childNodes.item(cp);
                if(part.nodeName === 'description' && part.firstChild) said.description = part.firstChild.nodeValue;
                if(part.nodeName === 'metadata') {
                    said.metadata = {};
                    for(var ca = 0; ca < part.attributes.length; ca++) said.metadata[part.attributes[ca].name] = part.attributes[ca].value;
                }
            }
            constraints.push(said);
        }
        tie.setConstraints(constraints);
        tie.updateName();
        return tie;
    },
    parseRoles: function(tie, roles, lookup, refs) {
        var i, j, d, type, role, roleName, identifier, description, coloring, referred, key;
        for(i = 0; i < roles.length; i++) {
            type = roles[i].getAttribute("type") || "??";
            roleName = roles[i].getAttribute("role");
            if(!roleName || roleName.match(/![^role].*!/)) roleName = "!role" + UniqueIdentity.nextId() + "!";
            identifier = roles[i].getAttribute("identifier") || false;
            coloring = roles[i].getAttribute("coloring") || "#000000";
            for(j = 0; j < refs.length; j++) {
                if(refs[j].getAttribute("mnemonic") === type) {
                    referred = lookup[refs[j].getAttribute("mnemonic")];
                    if(!referred) {
                        // Potentially stale lookup (component added earlier in XML). Rebuild once.
                        Model.markLookupsDirty();
                        var refreshed = (lookup === Model.getLookup('knot')) ? Model.getLookup('knot') : Model.getLookup('entity');
                        referred = refreshed[type];
                    }
                    if(!referred) {
                        // Cannot resolve target component; skip this role gracefully.
                        break;
                    }
                    role = new Role(tie, referred, (identifier === "true"), roles[i]);
                    role.role = roleName;
                    role.setColoring(coloring);
                    Model.addComponent(role);
                    role.updateName();
                    break; // only one should match
                }
            }
            if(role) {
                for(d = 0; d < roles[i].childNodes.length; d++) {
                    if(roles[i].childNodes.item(d).nodeName === 'description')
                        description = roles[i].childNodes.item(d);
                    // WIP: keys
                    if(roles[i].childNodes.item(d).nodeName === 'key') {
                        key = roles[i].childNodes.item(d);
                        role.keys.push({
                            stop: key.getAttribute("stop") || '1',
                            route: key.getAttribute("route"),
                            of: key.getAttribute("of"), 
                            branch: key.getAttribute("branch") || '1'
                        });
                    }
                }
                role.description = (description && description.firstChild) ? description.firstChild.nodeValue : '';
                // Enforce identifier=false for direct nexus links (NEXUS-ANCHOR/KNOT)
                var rn = role.node.node, ro = role.node.otherNode;
                if((rn.type === NodeType.NEXUS && (ro.type === NodeType.ANCHOR || ro.type === NodeType.KNOT)) ||
                   (ro.type === NodeType.NEXUS && (rn.type === NodeType.ANCHOR || rn.type === NodeType.KNOT))) {
                    role.setIdentifier(false);
                    var idx2 = role.operations.indexOf('toggleIdentifier');
                    if(idx2 >= 0) role.operations.splice(idx2, 1);
                }
            }
        }
    },
    toXML: function(schema) {
        var tie = schema.createElement("tie");
        if(Defaults.temporalization === 'crt' || Defaults.temporalization === 'bi')
            tie.setAttribute("identity", this.isEmpty(this.positIdentity) ? '' : this.positIdentity);
        if(this.historized)
            tie.setAttribute("timeRange", this.isEmpty(this.changingRange) ? '' : this.changingRange);
        var edges = this.node.edges;
        for(var i = 0; i < edges.length; i++) {
            var node = edges[i].otherNode;
            var role = Model.nodeToComponent(edges[i]);
            var component = Model.nodeToComponent(node);
            // unified role element (no explicit kind attribute; infer by mnemonic on load)
            var roleElement = schema.createElement("role");
            roleElement.setAttribute("role", this.isEmpty(role.role) ? "!role" + UniqueIdentity.nextId() + "!" : role.role);
            roleElement.setAttribute("type", this.isEmpty(component.mnemonic) ? "???" : component.mnemonic);
            if(role.coloring !== '#000000')
                roleElement.setAttribute("coloring", role.coloring);
            roleElement.setAttribute("identifier",
                    this.isEmpty(role.identifier) ? false : role.identifier);
            this.addDescriptionXML(roleElement, schema, role.description || component.description);
            // WIP: keys
            if(role.keys && role.keys.length > 0) {
                for(var k = 0; k < role.keys.length; k++) {
                    var key = schema.createElement("key");
                    key.setAttribute("stop", role.keys[k].stop);
                    key.setAttribute("route", role.keys[k].route);
                    key.setAttribute("of", role.keys[k].of);
                    key.setAttribute("branch", role.keys[k].branch);
                    roleElement.appendChild(key);
                }
            }
            Role.writeBend(edges[i], roleElement, schema);
            tie.appendChild(roleElement);
        }
        var self = this;
        this.constraints.forEach(function(said) {
            var constraint = schema.createElement("constraint");
            constraint.setAttribute("rule", said.rule);
            if(said.metadata) {
                var metadataElement = schema.createElement("metadata");
                Object.keys(said.metadata).forEach(function(name) { metadataElement.setAttribute(name, said.metadata[name]); });
                constraint.appendChild(metadataElement);
            }
            self.addDescriptionXML(constraint, schema, said.description);
            tie.appendChild(constraint);
        });
        var metadata = schema.createElement("metadata");
        metadata.setAttribute("capsule", this.encapsulation);
        if(Defaults.temporalization === 'crt' || Defaults.temporalization === 'bi') {
            metadata.setAttribute("generator", this.isEmpty(this.positGenerator) ? '' : this.positGenerator);
            metadata.setAttribute("assertive", this.isEmpty(this.assertive) ? '' : this.assertive);
        }
        if(this.historized) {
            metadata.setAttribute("restatable", this.isEmpty(this.restatable) ?
                    Defaults.restatability === 'true' : this.restatable);
        }
        metadata.setAttribute("deletable", this.isEmpty(this.deletable) ?
                Defaults.deletability === 'true' : this.deletable);
        metadata.setAttribute("idempotent", this.isEmpty(this.idempotent) ?
                Defaults.idempotency === 'true' : this.idempotent);
        tie.appendChild(metadata);
        this.addLayoutXML(tie, schema);
        this.addDescriptionXML(tie, schema, this.description);
        return tie;
    },
    contextualName: function() {
        var name;
        if(Component.showMnemonics) {
            name = this.toString();
            if(this.historized && (this.restatable || this.idempotent)) {
                name += ' (';
                if(this.restatable)
                    name += 'r';
                if(this.idempotent)
                    name += 'i';
                if(this.deletable)
                    name += 'd';
                if((Defaults.temporalization === 'crt' || Defaults.temporalization === 'bi') && this.assertive)
                    name += 'a';
                name += ')';
            }
            if(this.postfixes.length > 0) 
                name += ' [' + this.postfixes.join(', ') + ']'; 
        }
        else
            name = '';
        return name;
    },
    toString: function() {
        var i, edge, component, role, name="";
        for(i = 0; edge = this.node.edges[i]; i++) {
            if(i > 0)
                name += "_";
            component = Model.nodeToComponent(edge.otherNode);
            role = Model.nodeToComponent(edge);
            name += component.mnemonic + "_" + role.role;
        }
        return name;
    },
};

// inheritance
Object.setPrototypeOf(Tie.prototype, Component.prototype);

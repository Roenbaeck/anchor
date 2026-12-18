// ModelCheck: what has to be right in an Anchor model before anything is generated from it. It finds the mistakes that make
// a generator give an error far from their cause, or no error and names such as GEN_undefined: a setting missing from the
// <metadata> of the model, a knot or a role that refers to something that is not there, two constructs with the same
// mnemonic, an attribute that is both knotted and not, a tie with fewer than two anchors or nexuses.
//
// It is the rules of anchor.xsd that a program can check without an XML Schema 1.1 processor, plus the settings that the
// generators read. It reads the element that is the schema through the few parts of the DOM that both a browser and
// modules/DomFacade.js have (nodeType, nodeName, getAttribute, childNodes), so it runs in the generator in Snowflake
// (tools/build-snowflake-generator.ps1) and under Jint as well. ES5, no dependencies.
//
//   ModelCheck.problems(schemaElement)  an array of messages, empty if the model is right
//   ModelCheck.hints(schemaElement)     messages of the same kind about what is right but could be said more simply (the
//                                       constraints of ties), which the modeler shows as hints and a generator does not ask for
//   ModelCheck.assert(schemaElement [, defaults, target])    throws an Error that lists the problems, if there are any;
//                                       the settings and their values (default: Snowflake's) and the database can be given
//   ModelCheck.metadata                 the settings that a model needs, with the value that the modeler would give them
//   ModelCheck.constraints.read(rule)   a rule of a constraint of a tie, read (docs/CONSTRAINTS.md)
//   ModelCheck.constraints.of(roles, rules, historized)    what the constraints of a tie say, and their problems and hints
var ModelCheck = (function () {
    // What the generators read from the <metadata> of the model, with the modeler's default for a Snowflake model. The
    // generators do not fill in what is missing, so a missing setting is an error here. databaseTarget and temporalization
    // are not in the list: the generator sets them (the temporalization may come from its arguments).
    var METADATA = {
        changingRange: 'datetime', encapsulation: 'public', identity: 'int', metadataPrefix: 'Metadata', metadataType: 'int',
        metadataUsage: 'true', changingSuffix: 'ChangedAt', identitySuffix: 'ID', positIdentity: 'int', positGenerator: 'true',
        positingRange: 'datetime', positingSuffix: 'PositedAt', positorRange: 'tinyint', positorSuffix: 'Positor',
        reliabilityRange: 'decimal(5,2)', reliabilitySuffix: 'Reliability', defaultReliability: '1', deleteReliability: '0',
        assertionSuffix: 'Assertion', partitioning: 'false', entityIntegrity: 'true', restatability: 'true',
        idempotency: 'false', assertiveness: 'true', naming: 'improved', positSuffix: 'Posit', annexSuffix: 'Annex',
        chronon: 'timestamp_ntz(9)', now: 'sysdate()', dummySuffix: 'Dummy', versionSuffix: 'Version',
        statementTypeSuffix: 'StatementType', checksumSuffix: 'Checksum', businessViews: 'true', decisiveness: 'true',
        equivalence: 'false', equivalentSuffix: 'EQ', equivalentRange: 'tinyint', deletability: 'false',
        deletablePrefix: 'Deletable', deletionSuffix: 'Deleted', privacy: 'Ignore', checksum: 'false', triggers: 'true',
        knotAliases: 'false', naturalKeyAttributes: 'true'
    };

    function elements(parent, name) {
        var found = [];
        var nodes = parent.childNodes || [];
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].nodeType === 1 && (name === undefined || nodes[i].nodeName === name)) found.push(nodes[i]);
        }
        return found;
    }

    function attribute(element, name) {
        var value = element.getAttribute(name);
        return value === null || value === undefined ? null : value;
    }

    function blank(value) {
        return value === null || /^\s*$/.test(value);
    }

    // CONSTRAINTS of ties (docs/CONSTRAINTS.md): <constraint rule="{({teaches, at}, 1, *), (in, 1, 1)}"/> in a tie. A rule is
    // read into terms, each some roles of the tie with the least and the most number of combinations of them that each
    // combination of the constraint's other roles occurs with. A rule that begins with a word is a form of a later version.
    var SYMBOLS = '{}(),';

    function tokensOf(text) {
        var list = [], i = 0, n = text.length;
        while (i < n) {
            var c = text.charAt(i);
            if (/\s/.test(c)) { i++; continue; }
            if (SYMBOLS.indexOf(c) >= 0) { list.push({ symbol: c, at: i }); i++; continue; }
            var start = i;
            while (i < n && !/\s/.test(text.charAt(i)) && SYMBOLS.indexOf(text.charAt(i)) < 0) i++;
            list.push({ word: text.substring(start, i), at: start });
        }
        return list;
    }

    // { form: 'cardinality', terms: [{ roles: [{ type, name }], least, most (null for *) }], qualifiers: [the words after }] },
    // { form: 'unknown', keyword }, or { error, at } (where in the text it stops being the notation)
    function readRule(text) {
        text = text === null || text === undefined ? '' : String(text);
        var list = tokensOf(text), p = 0;
        function next() { return list[p]; }
        function is(token, symbol) { return !!token && token.symbol === symbol; }
        function fail(message) { return { error: message, at: list[p] ? list[p].at : text.length }; }
        function readRole() {
            var words = [];
            while (next() && next().word !== undefined) { words.push(next().word); p++; }
            if (words.length === 1) return { name: words[0] };
            if (words.length === 2) return { type: words[0], name: words[1] };
            return fail(words.length ? 'a role is its name, or its type and its name' : 'a role is missing');
        }
        if (!list.length) return { error: 'it is empty', at: 0 };
        if (list[0].word !== undefined) return { form: 'unknown', keyword: list[0].word };
        if (!is(list[0], '{')) return fail('a rule begins with {');
        p = 1;
        var terms = [], role;
        for (;;) {
            if (!is(next(), '(')) return fail('a term begins with (');
            p++;
            var roles = [];
            if (is(next(), '{')) {
                p++;
                for (;;) {
                    role = readRole();
                    if (role.error) return role;
                    roles.push(role);
                    if (is(next(), ',')) { p++; continue; }
                    if (is(next(), '}')) { p++; break; }
                    return fail('the roles of a term are separated by , and end with }');
                }
            } else {
                role = readRole();
                if (role.error) return role;
                roles.push(role);
            }
            if (!is(next(), ',')) return fail('a term is its roles, its least and its most, separated by ,');
            p++;
            if (!next() || !/^[0-9]+$/.test(next().word || '')) return fail('the least of a term is a whole number');
            var least = Number(next().word);
            p++;
            if (!is(next(), ',')) return fail('a term is its roles, its least and its most, separated by ,');
            p++;
            if (!next() || !/^([0-9]+|\*)$/.test(next().word || '')) return fail('the most of a term is a whole number or *');
            var most = next().word === '*' ? null : Number(next().word);
            p++;
            if (!is(next(), ')')) return fail('a term ends with )');
            p++;
            terms.push({ roles: roles, least: least, most: most });
            if (is(next(), ',')) { p++; continue; }
            if (is(next(), '}')) { p++; break; }
            return fail('the terms are separated by , and end with }');
        }
        if (terms.length < 2) return { error: 'a constraint has at least two terms', at: 0 };
        var qualifiers = [];
        for (; p < list.length; p++) {
            if (list[p].word === undefined) return fail('only words may follow the }');
            qualifiers.push(list[p].word);
        }
        return { form: 'cardinality', terms: terms, qualifiers: qualifiers };
    }

    // The constraints of a tie, from its roles ([{ type, name, identifier, entity }], where entity says that the role is of an
    // anchor or a nexus and not of a knot), its rules and whether it is historized. For each rule: its problems, its hints,
    // what it says in words, and its terms, with the roles as indexes into the roles.
    function constraintsOf(roles, rules, historized) {
        var all = [], identifiers = [], base = [], i, r, t;
        for (i = 0; i < roles.length; i++) {
            all.push(i);
            if (roles[i].identifier) identifiers.push(i);
        }
        // what the tie says by itself: its identifiers are a key, or, when it has none, each role of an anchor or a nexus is
        if (identifiers.length) base.push({ from: identifiers, to: all });
        else for (i = 0; i < roles.length; i++) if (roles[i].entity) base.push({ from: [i], to: all });

        function has(set, index) { return set.indexOf(index) >= 0; }
        function minus(set, other) {
            var left = [];
            for (var k = 0; k < set.length; k++) if (!has(other, set[k])) left.push(set[k]);
            return left;
        }
        function within(small, large) {
            for (var k = 0; k < small.length; k++) if (!has(large, small[k])) return false;
            return true;
        }
        function ordered(set) { return set.slice().sort(function (a, b) { return a - b; }); }
        // the roles that the dependencies decide from some roles
        function closure(start, dependencies) {
            var reached = start.slice(), grown = true;
            while (grown) {
                grown = false;
                for (var d = 0; d < dependencies.length; d++) {
                    if (!within(dependencies[d].from, reached)) continue;
                    for (var k = 0; k < dependencies[d].to.length; k++) {
                        if (!has(reached, dependencies[d].to[k])) { reached.push(dependencies[d].to[k]); grown = true; }
                    }
                }
            }
            return reached;
        }
        function label(index) { return (roles[index].type ? roles[index].type + ' ' : '') + roles[index].name; }
        function listed(set) {
            var names = [], sorted = ordered(set);
            for (var k = 0; k < sorted.length; k++) names.push(label(sorted[k]));
            return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names.join('');
        }
        function commas(set) {
            var names = [], sorted = ordered(set);
            for (var k = 0; k < sorted.length; k++) names.push(label(sorted[k]));
            return names.join(', ');
        }
        function sentence(others, targets, least, most) {
            var subject = others.length === 1 ? 'each ' + label(others[0]) : 'each combination of ' + listed(others);
            var count = most === 1 ? 'exactly one' : least === null ? 'at most ' + most : most === null ? 'at least ' + least :
                least === most ? 'exactly ' + least : 'between ' + least + ' and ' + most;
            var object = targets.length === 1 ? label(targets[0]) : (most === 1 ? 'combination' : 'combinations') + ' of ' + listed(targets);
            var text = (historized ? 'at any time, ' : '') + subject + ' occurs with ' + count + ' ' + object + '.';
            return text.charAt(0).toUpperCase() + text.substring(1);
        }

        var results = [];
        for (r = 0; r < rules.length; r++) {
            var rule = rules[r] === null || rules[r] === undefined ? '' : String(rules[r]);
            var result = { rule: rule, problems: [], hints: [], words: [], terms: null, roles: [], dependencies: [], says: false, known: false };
            results.push(result);
            if (blank(rule)) { result.problems.push('has no rule'); continue; }
            var read = readRule(rule);
            if (read.error) {
                result.problems.push('is not the notation at ' + (read.at < rule.length ? '"' + rule.substring(read.at, read.at + 12) + '"' : 'its end') + ': ' + read.error);
                continue;
            }
            if (read.form !== 'cardinality' || read.qualifiers.length) {
                result.hints.push('has ' + (read.form !== 'cardinality' ? 'a form, "' + read.keyword + '",' : 'a qualifier, "' + read.qualifiers.join(' ') + '",') +
                    ' that this version does not know, so it is kept as it is written and not checked');
                continue;
            }
            var seen = {}, terms = [], zero = false;
            for (t = 0; t < read.terms.length; t++) {
                var term = read.terms[t], indexes = [];
                for (var q = 0; q < term.roles.length; q++) {
                    var named = term.roles[q], found = [];
                    for (i = 0; i < roles.length; i++) {
                        if (roles[i].name === named.name && (!named.type || roles[i].type === named.type)) found.push(i);
                    }
                    if (!found.length) result.problems.push('has a role that is not in the tie: ' + (named.type ? named.type + ' ' : '') + named.name);
                    else if (found.length > 1) result.problems.push('says ' + named.name + ', which ' + found.length + ' roles of the tie are called, so it has to say which, as in ' + label(found[0]));
                    else if (seen[found[0]]) result.problems.push('has ' + label(found[0]) + ' more than once');
                    else { seen[found[0]] = true; indexes.push(found[0]); }
                }
                if (term.most === 0) result.problems.push('has a term whose most is 0, which no combination in the tie keeps');
                else if (term.most !== null && term.least > term.most) result.problems.push('has a term whose least, ' + term.least + ', is greater than its most, ' + term.most);
                if (term.least === 0) zero = true;
                terms.push({ roles: indexes, least: term.least, most: term.most });
            }
            if (result.problems.length) continue;
            result.known = true;
            result.terms = terms;
            for (t = 0; t < terms.length; t++) result.roles = result.roles.concat(terms[t].roles);
            for (t = 0; t < terms.length; t++) {
                var others = minus(result.roles, terms[t].roles), least = terms[t].least > 1 ? terms[t].least : null, most = terms[t].most;
                if (most === 1) result.dependencies.push({ from: others, to: terms[t].roles });
                if (least === null && most === null) continue;
                result.says = true;
                result.words.push(sentence(others, terms[t].roles, least, most));
            }
            if (zero) result.hints.push('has a least of 0, which says the same as 1: a combination that is in the tie is in it at least once');
            if (!result.says) result.hints.push('says nothing, since each of its terms allows any number');
        }

        // what the tie says already, by itself and in its other constraints: the later of two constraints that say the same
        // is the one that says nothing more
        var kept = [];
        for (r = 0; r < results.length; r++) kept.push(results[r].says);
        function dependenciesBut(skip) {
            var list = base.slice();
            for (var o = 0; o < results.length; o++) if (o !== skip && kept[o]) list = list.concat(results[o].dependencies);
            return list;
        }
        function said(result, dependencies) {
            for (var k = 0; k < result.terms.length; k++) {
                var term = result.terms[k];
                if (term.least > 1) return false;
                if (term.most !== null && !within(term.roles, closure(minus(result.roles, term.roles), dependencies))) return false;
            }
            return true;
        }
        for (r = results.length - 1; r >= 0; r--) {
            if (!kept[r] || !said(results[r], dependenciesBut(r))) continue;
            kept[r] = false;
            results[r].hints.push('says nothing more than ' + (said(results[r], base) ?
                (identifiers.length ? 'the identifiers do' : 'the tie does by being one to one') :
                (identifiers.length ? 'the identifiers and the other constraints of the tie do' : 'the other constraints of the tie do')));
        }
        var everything = dependenciesBut(-1);
        for (r = 0; r < results.length; r++) {
            if (!kept[r]) continue;
            for (t = 0; t < results[r].terms.length; t++) {
                if (results[r].terms[t].most !== 1) continue;
                var decided = results[r].terms[t].roles, deciding = minus(results[r].roles, decided);
                if (results[r].roles.length === all.length) {
                    if (identifiers.length && deciding.length < identifiers.length && within(deciding, identifiers)) {
                        results[r].hints.push('makes ' + listed(deciding) + ' a key, which lies within the identifiers, so they could be just ' +
                            (deciding.length > 1 ? 'those roles' : 'that role'));
                    }
                } else if (closure(deciding, everything).length < all.length) {
                    results[r].hints.push('says that ' + listed(deciding) + (deciding.length > 1 ? ' decide ' : ' decides ') + listed(decided) +
                        ' without being a key, so the tie holds two facts and could be split, into (' + commas(deciding.concat(decided)) +
                        ') and (' + commas(minus(all, decided)) + ')');
                }
            }
        }
        return results;
    }

    // the roles of a tie as constraintsOf reads them, and its constraints
    function tieConstraints(tie, entities) {
        var list = elements(tie, 'role'), roles = [], rules = [], constraints = elements(tie, 'constraint'), i;
        for (i = 0; i < list.length; i++) {
            var type = attribute(list[i], 'type') || '';
            roles.push({ type: type, name: attribute(list[i], 'role') || '', identifier: attribute(list[i], 'identifier') === 'true', entity: !!entities[type] });
        }
        for (i = 0; i < constraints.length; i++) rules.push(attribute(constraints[i], 'rule'));
        return constraintsOf(roles, rules, !blank(attribute(tie, 'timeRange')));
    }

    function entitiesOf(root) {
        var entities = {}, list = elements(root, 'anchor').concat(elements(root, 'nexus'));
        for (var i = 0; i < list.length; i++) if (attribute(list[i], 'mnemonic') !== null) entities[attribute(list[i], 'mnemonic')] = true;
        return entities;
    }

    function tieNameOf(tie) {
        var roles = elements(tie, 'role'), parts = [];
        for (var i = 0; i < roles.length; i++) parts.push((attribute(roles[i], 'type') || '') + '_' + (attribute(roles[i], 'role') || ''));
        return parts.join('_');
    }

    // defaults (the settings of the database that the model is for, with their values) and the name of the database are
    // optional: a generator for one database gives them, and the message says what the modeler would give a model for it
    function problems(root, defaults, target) {
        var settings = defaults || METADATA;
        var found = [];
        function problem(where, message) { found.push((where ? where + ': ' : '') + message); }

        if (!root || root.nodeName !== 'schema') {
            problem('', 'the XML has to start with a schema element, as the Anchor Modeler saves a model (Generate > XML code)');
            return found;
        }

        // the settings of the model
        var metadataElements = elements(root, 'metadata');
        if (metadataElements.length !== 1) {
            problem('', 'the schema has to have one metadata element of its own, and it has ' + metadataElements.length);
        } else {
            var metadata = metadataElements[0];
            var missing = [];
            for (var name in settings) {
                if (Object.prototype.hasOwnProperty.call(settings, name) && attribute(metadata, name) === null) {
                    missing.push(name + '="' + settings[name] + '"');
                }
            }
            if (missing.length > 0) {
                problem('the metadata', 'these settings are missing (the generator does not fill in a setting; the values are what the modeler would give a ' +
                    (target || 'Snowflake') + ' model): ' + missing.join(', '));
            }
            for (var setting in settings) {
                if (!Object.prototype.hasOwnProperty.call(settings, setting)) continue;
                var given = attribute(metadata, setting);
                if (given !== null && (settings[setting] === 'true' || settings[setting] === 'false') && given !== 'true' && given !== 'false') {
                    problem('the metadata', setting + ' has to be "true" or "false", not "' + given + '"');
                }
            }
            var naming = attribute(metadata, 'naming');
            if (naming !== null && naming !== 'original' && naming !== 'improved') {
                problem('the metadata', 'naming has to be "original" or "improved", not "' + naming + '"');
            }
            var temporalization = attribute(metadata, 'temporalization');
            if (temporalization !== null && temporalization !== 'uni' && temporalization !== 'bi' && temporalization !== 'crt') {
                problem('the metadata', 'temporalization has to be "uni", "bi" or "crt", not "' + temporalization + '"');
            }
        }

        var knots = elements(root, 'knot'), anchors = elements(root, 'anchor'), nexuses = elements(root, 'nexus'), ties = elements(root, 'tie');
        var knotMnemonics = {}, entityMnemonics = {}, anchorMnemonics = {}, nexusMnemonics = {};

        function required(where, element, names) {
            for (var i = 0; i < names.length; i++) {
                if (blank(attribute(element, names[i]))) problem(where, 'it has no ' + names[i]);
            }
        }

        for (var k = 0; k < knots.length; k++) {
            var knot = knots[k], knotName = 'knot ' + (attribute(knot, 'mnemonic') || '(without mnemonic)');
            required(knotName, knot, ['mnemonic', 'descriptor', 'identity', 'dataRange']);
            var knotMnemonic = attribute(knot, 'mnemonic');
            if (knotMnemonic !== null) {
                if (knotMnemonics[knotMnemonic]) problem(knotName, 'another knot has the same mnemonic');
                knotMnemonics[knotMnemonic] = true;
            }
        }

        function entity(element, kind, mnemonics) {
            var mnemonic = attribute(element, 'mnemonic'), where = kind + ' ' + (mnemonic || '(without mnemonic)');
            required(where, element, ['mnemonic', 'descriptor', 'identity']);
            if (mnemonic !== null) {
                if (entityMnemonics[mnemonic]) problem(where, 'another anchor or nexus has the same mnemonic');
                if (knotMnemonics[mnemonic]) problem(where, 'a knot has the same mnemonic');
                entityMnemonics[mnemonic] = true;
                mnemonics[mnemonic] = true;
            }
            return where;
        }

        // the mnemonics of all entities first, since a role refers to one declared later
        for (var a = 0; a < anchors.length; a++) entity(anchors[a], 'anchor', anchorMnemonics);
        for (var n = 0; n < nexuses.length; n++) entity(nexuses[n], 'nexus', nexusMnemonics);

        function attributesOf(owner, where) {
            var seen = {}, list = elements(owner, 'attribute');
            for (var i = 0; i < list.length; i++) {
                var attributeElement = list[i], mnemonic = attribute(attributeElement, 'mnemonic');
                var here = where + ', attribute ' + (mnemonic || '(without mnemonic)');
                required(here, attributeElement, ['mnemonic', 'descriptor']);
                if (mnemonic !== null) {
                    if (seen[mnemonic]) problem(here, 'another attribute of the ' + where + ' has the same mnemonic');
                    seen[mnemonic] = true;
                }
                var knotRange = attribute(attributeElement, 'knotRange'), dataRange = attribute(attributeElement, 'dataRange');
                if (blank(knotRange) === blank(dataRange)) {
                    problem(here, blank(knotRange) ? 'it has neither a dataRange (its own values) nor a knotRange (a knot)' :
                        'it has both a dataRange and a knotRange; it is either knotted or not');
                } else if (!blank(knotRange) && !knotMnemonics[knotRange]) {
                    problem(here, 'its knotRange "' + knotRange + '" is not a knot of the model');
                }
            }
        }

        function keysIn(owner) {
            var list = [];
            var stack = [owner];
            while (stack.length > 0) {
                var current = stack.pop(), children = elements(current);
                for (var i = 0; i < children.length; i++) {
                    if (children[i].nodeName === 'key') list.push(children[i]); else stack.push(children[i]);
                }
            }
            return list;
        }

        var routes = {};   // 'entity route' that some key makes up
        var allKeys = keysIn(root);
        for (var key = 0; key < allKeys.length; key++) {
            var of = attribute(allKeys[key], 'of'), route = attribute(allKeys[key], 'route');
            if (blank(of) || blank(route)) {
                problem('key', 'a key needs both an "of" (the anchor or nexus it is a key of) and a "route"');
            } else if (!entityMnemonics[of]) {
                problem('key', 'a key of "' + of + '", which is not an anchor or nexus of the model');
            } else routes[of + ' ' + route] = true;
        }

        function identifiersOf(owner, where) {
            var list = elements(owner, 'identifier');
            for (var i = 0; i < list.length; i++) {
                var route = attribute(list[i], 'route'), mnemonic = attribute(owner, 'mnemonic');
                if (blank(route)) problem(where, 'an identifier has no route');
                else if (!routes[mnemonic + ' ' + route]) problem(where, 'the identifier route "' + route + '" is not made up by any key of ' + mnemonic + ' (a key element with of="' + mnemonic + '" and route="' + route + '", in its attributes or roles)');
            }
        }

        function roles(owner, where) {
            var list = elements(owner, 'role'), anchorRoles = 0;
            for (var i = 0; i < list.length; i++) {
                var role = attribute(list[i], 'role'), type = attribute(list[i], 'type');
                var here = where + ', role ' + (role || '(without name)');
                required(here, list[i], ['role', 'type']);
                if (type !== null) {
                    if (!entityMnemonics[type] && !knotMnemonics[type]) problem(here, 'its type "' + type + '" is not an anchor, nexus or knot of the model');
                    if (anchorMnemonics[type]) anchorRoles++;
                }
                var identifier = attribute(list[i], 'identifier');
                if (identifier !== null && identifier !== 'true' && identifier !== 'false') problem(here, 'identifier has to be "true" or "false", not "' + identifier + '"');
            }
            return { list: list, anchorRoles: anchorRoles };
        }

        for (var ai = 0; ai < anchors.length; ai++) {
            var anchorWhere = 'anchor ' + (attribute(anchors[ai], 'mnemonic') || '(without mnemonic)');
            attributesOf(anchors[ai], anchorWhere);
            identifiersOf(anchors[ai], anchorWhere);
        }
        for (var ni = 0; ni < nexuses.length; ni++) {
            var nexusWhere = 'nexus ' + (attribute(nexuses[ni], 'mnemonic') || '(without mnemonic)');
            attributesOf(nexuses[ni], nexusWhere);
            identifiersOf(nexuses[ni], nexusWhere);
            var nexusRoles = roles(nexuses[ni], nexusWhere);
            if (elements(nexuses[ni], 'constraint').length) problem(nexusWhere, 'a nexus has no constraints (docs/CONSTRAINTS.md): its identity is its key, and its natural keys are routes');
            if (nexusRoles.anchorRoles < 1) problem(nexusWhere, 'a nexus has to have a role that is an anchor');
            for (var nr = 0; nr < nexusRoles.list.length; nr++) {
                if (attribute(nexusRoles.list[nr], 'identifier') === 'true') {
                    problem(nexusWhere + ', role ' + (attribute(nexusRoles.list[nr], 'role') || '(without name)'), 'the identity of a nexus identifies it, so a role of it is never an identifier');
                }
            }
        }

        var tieNames = {};
        for (var ti = 0; ti < ties.length; ti++) {
            var tieRoles = roles(ties[ti], 'tie ' + (ti + 1));
            var parts = [], seenRoles = {}, entityRoles = 0;
            for (var tr = 0; tr < tieRoles.list.length; tr++) {
                var type = attribute(tieRoles.list[tr], 'type') || '', roleName = attribute(tieRoles.list[tr], 'role') || '';
                parts.push(type + '_' + roleName);
                if (entityMnemonics[type]) entityRoles++;
                if (seenRoles[type + ' ' + roleName]) problem('tie ' + parts.join('_'), 'two of its roles are the same type with the same role name, "' + type + ' ' + roleName + '"');
                seenRoles[type + ' ' + roleName] = true;
            }
            var tieName = parts.join('_');
            if (tieRoles.list.length < 2) problem('tie ' + tieName, 'a tie has at least two roles, and it has ' + tieRoles.list.length);
            else if (entityRoles < 2) problem('tie ' + tieName, 'a tie has to have at least two roles that are anchors or nexuses (the same one twice is fine), and it has ' + entityRoles);
            if (tieNames[tieName]) problem('tie ' + tieName, 'another tie has the same roles, so the same name');
            tieNames[tieName] = true;
            var constraints = tieConstraints(ties[ti], entityMnemonics);
            for (var tc = 0; tc < constraints.length; tc++) {
                for (var cp = 0; cp < constraints[tc].problems.length; cp++) problem('tie ' + tieName, 'constraint ' + (tc + 1) + ' ' + constraints[tc].problems[cp]);
            }
        }

        return found;
    }

    // what a generator does not mind but a reader would, as messages like those of problems: for now, constraints of ties that
    // say nothing more, or could be said more simply, or are of a form that this version does not know
    function hints(root) {
        var found = [];
        if (!root || root.nodeName !== 'schema') return found;
        var ties = elements(root, 'tie'), entities = entitiesOf(root);
        for (var t = 0; t < ties.length; t++) {
            var constraints = tieConstraints(ties[t], entities);
            for (var c = 0; c < constraints.length; c++) {
                for (var h = 0; h < constraints[c].hints.length; h++) found.push('tie ' + tieNameOf(ties[t]) + ': constraint ' + (c + 1) + ' ' + constraints[c].hints[h]);
            }
        }
        return found;
    }

    function assertValid(root, defaults, target) {
        var found = problems(root, defaults, target);
        if (found.length === 0) return;
        throw new Error('The model has ' + found.length + (found.length === 1 ? ' problem' : ' problems') + ', so nothing was generated:\n  - ' +
            found.join('\n  - ') + '\nCorrect the model XML and generate again.');
    }

    return { problems: problems, hints: hints, assert: assertValid, metadata: METADATA, constraints: { read: readRule, of: constraintsOf } };
})();

// TieConstraints: the constraints of a tie in the graph (docs/CONSTRAINTS.md). The number on the tie (NodeView.setBadge) counts
// them; pointing at it shows what they say, beside the tie, and clicking it selects the tie, whose form has a field for each.
// Pointing at a constraint in the form lights the lines of its roles.
import { SVG, SVGNS } from './config.js';
import { Model } from './Model.js';
import { EventHandler } from './EventHandler.js';

export var TieConstraints = {
    label: null,
    lit: [],
    init: function() {
        Model.on('replaced', function() { TieConstraints.leave(); TieConstraints.lit = []; });
    },
    // the lines of the label: what each constraint says, or its rule and what is wrong with it, numbered when there are several
    linesOf: function(tie) {
        var read = tie.readConstraints(), lines = [], several = read.length > 1;
        read.forEach(function(result, i) {
            var number = several ? (i + 1) + '. ' : '';
            var said = result.problems.length ? [] : result.words;
            var notes = result.problems.length ? result.problems : result.hints;
            if(!said.length) lines.push({ text: number + result.rule, indent: false });
            said.forEach(function(line, j) { lines.push({ text: (j ? '' : number) + line, indent: j > 0 && several }); });
            notes.forEach(function(note) {
                lines.push({ text: 'It ' + note + '.', indent: several, note: true, bad: result.problems.length > 0 });
            });
        });
        return lines;
    },
    point: function(tie) {
        TieConstraints.leave();
        if(!tie.constraints.length || !SVG) return;
        var x = tie.node.xPosition + 24, y = tie.node.yPosition - 12;
        var text = document.createElementNS(SVGNS, 'text');
        text.setAttribute('class', 'constraintLabel');
        TieConstraints.linesOf(tie).forEach(function(line, i) {
            var span = document.createElementNS(SVGNS, 'tspan');
            span.setAttribute('x', x + (line.indent ? 14 : 0));
            if(i === 0) span.setAttribute('y', y); else span.setAttribute('dy', '1.3em');
            if(line.note) span.setAttribute('class', line.bad ? 'note bad' : 'note');
            span.textContent = line.text;
            text.appendChild(span);
        });
        SVG.appendChild(text);
        TieConstraints.label = text;
    },
    leave: function() {
        if(TieConstraints.label && TieConstraints.label.parentNode)
            TieConstraints.label.parentNode.removeChild(TieConstraints.label);
        TieConstraints.label = null;
    },
    // a click on the number selects the tie alone, unless it ended a drag; the interaction goes on, so the click ends as any other
    select: function(tie) {
        var interaction = EventHandler.getInteraction();
        if(interaction === 'whileDragging' || interaction === 'completeDragging') return;
        EventHandler.selectedComponents.slice(0).forEach(function(component) {
            if(component !== tie) EventHandler.removeComponentFromSelection(component);
        });
        if(!EventHandler.isSelected(tie)) EventHandler.addComponentToSelection(tie);
        tie.setHighlight(false);
    },
    // the lines of the roles of the tie with these indexes (into tie.roles()) are lit, and no others
    light: function(tie, indexes) {
        TieConstraints.lit.forEach(function(path) { path.classList.remove('constraintLit'); });
        TieConstraints.lit = [];
        tie.roles().forEach(function(role, i) {
            var path = role.view && role.view.svg.pathElement;
            if(!path || indexes.indexOf(i) < 0) return;
            path.classList.add('constraintLit');
            TieConstraints.lit.push(path);
        });
    }
};

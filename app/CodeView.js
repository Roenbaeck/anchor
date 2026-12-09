// CodeView: what is generated from the model (SQL, XML, JSON bindings), shown to be read, copied and saved. It is not edited
// here: the text is made from the model, and a change to it would not go back into the model. The model is edited as XML in
// the XML tab of the panel (app/XmlView.js), which the dialog offers for the XML.
//
// The text is shown with the colors of its language (the --syn-* tokens of the theme). Copy and Download take the text as it was
// made, which is also exactly what is shown: the colors are spans around parts of it, nothing is added.
import { Actions } from './Actions.js';
import { Outline } from './Outline.js';

var SQL_KEYWORDS = {};
('add after all alter and as asc assertion begin between by cascade case cast catch check cluster clustered column comment commit ' +
 'constraint create cross current_timestamp database declare default deferrable delete desc distinct drop each else end ' +
 'exception exec execute exists false fetch for foreign from full function go grant group having identity if immediate in ' +
 'index inner insert instead into is join key language lateral left like limit loop matched merge nonclustered not null of ' +
 'on or order outer output over partition primary print procedure qualify raiserror references rely replace return returns ' +
 'right rollback row rows schema select sequence set table then throw to top transaction trigger true truncate try union ' +
 'unique update using values view when where while with').split(' ').forEach(function(word) { SQL_KEYWORDS[word] = true; });

function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function span(kind, text) {
    return '<span class="tk-' + kind + '">' + escapeHtml(text) + '</span>';
}

export var CodeView = {
    dialog: function() { return document.getElementById('codeView'); },
    current: null,      // { text, file, type } of what is shown
    init: function() {
        var dialog = CodeView.dialog();
        if(!dialog) return;
        // Escape closes the dialog by itself (a modal <dialog>), and the browser says so a moment later
        dialog.addEventListener('close', CodeView.release, false);
        // a click beside the dialog (on the dimmed page) closes it, as for the other dialogs
        dialog.addEventListener('click', function(event) { if(event.target === dialog) CodeView.close(); }, false);
    },
    // options: title, text, language ('sql', 'xml', 'json' or none), meta (what the text is: shown next to the title), file and
    // type (the name and the media type of the download; without a file there is nothing to download), wrap (long lines are
    // wrapped, for a link), edit (the XML can be edited in the panel)
    show: function(options) {
        var dialog = CodeView.dialog();
        CodeView.current = { text: options.text, file: options.file || null, type: options.type || 'text/plain' };
        document.getElementById('codeViewTitle').textContent = options.title;
        document.getElementById('codeViewMeta').textContent = options.meta || '';
        var download = document.getElementById('codeDownload');
        download.hidden = !options.file;
        if(options.file) {
            download.textContent = 'Download ' + options.file.replace(/^.*\./, '.');
            download.title = 'Save what is shown as the file ' + options.file;
        }
        document.getElementById('codeEdit').hidden = !options.edit;
        var code = document.getElementById('codeText');
        code.classList.toggle('wrap', !!options.wrap);
        code.textContent = '';
        code.appendChild(Actions.preformat(options.text, options.language));
        code.scrollTop = 0;
        code.scrollLeft = 0;
        if(!dialog.open) dialog.showModal();
        Actions.stopKeyboardEvents(); // the keys of the modeler must not act while the dialog is open
        code.focus({ preventScroll: true });
    },
    close: function() {
        var dialog = CodeView.dialog();
        if(dialog.open) dialog.close();
        CodeView.release();
    },
    // whichever way the dialog is closed, the text is let go, as it can be large
    release: function() {
        if(CodeView.dialog().open) return;
        document.getElementById('codeText').textContent = '';
        CodeView.current = null;
    },
    copy: function() {
        if(!CodeView.current) return;
        Actions.copyText(CodeView.current.text).then(function(copied) {
            Actions.notify(copied ? 'Copied.' : 'The browser would not copy. Select the text and press Ctrl+C.');
        });
    },
    download: function() {
        if(!CodeView.current || !CodeView.current.file) return;
        Actions.downloadText(CodeView.current.text, CodeView.current.file, CodeView.current.type);
    },
    // the XML of the model is edited in the panel, where what is typed becomes the model when it is right
    editXml: function() {
        CodeView.close();
        Outline.setOpen(true, true);
        Outline.showView('xml');
        var text = document.getElementById('xmlText');
        if(text) text.focus();
    },

    // THE COLORS ----------------------------------------------------------
    // HTML for the text with the parts of its language in spans; its text content is the text itself
    highlight: function(text, language) {
        if(language === 'sql') return CodeView.highlightSQL(text);
        if(language === 'xml') return CodeView.highlightXML(text);
        if(language === 'json') return CodeView.highlightJSON(text);
        return escapeHtml(text);
    },
    // comments, string literals, quoted names, numbers and the keywords; the rest is as it is
    highlightSQL: function(text) {
        var out = [], last = 0, match;
        var token = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"\n]*"|\[[^\]\n]*\]|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b/g;
        while((match = token.exec(text))) {
            var word = match[0], first = word.charAt(0), kind = null;
            if(first === '-' || first === '/') kind = 'com';
            else if(first === '\'') kind = 'str';
            else if(first === '"' || first === '[') kind = null;
            else if(first >= '0' && first <= '9') kind = 'num';
            else if(SQL_KEYWORDS[word.toLowerCase()]) kind = 'kw';
            if(kind === null) continue;
            out.push(escapeHtml(text.slice(last, match.index)), span(kind, word));
            last = token.lastIndex;
        }
        out.push(escapeHtml(text.slice(last)));
        return out.join('');
    },
    // the markup (tags with their names, the names of attributes, their values in quotes, comments) and the text between it
    highlightXML: function(text) {
        var out = [], i = 0, n = text.length;
        while(i < n) {
            var open = text.indexOf('<', i);
            if(open < 0) open = n;
            if(open > i) out.push(escapeHtml(text.slice(i, open)));
            if(open >= n) break;
            if(text.startsWith('<!--', open)) {
                var endComment = text.indexOf('-->', open);
                endComment = endComment < 0 ? n : endComment + 3;
                out.push(span('com', text.slice(open, endComment)));
                i = endComment;
                continue;
            }
            // a tag: up to the > that is not in a quoted value
            var j = open + 1, quote = null;
            while(j < n && (quote || text.charAt(j) !== '>')) {
                var c = text.charAt(j);
                if(quote) { if(c === quote) quote = null; }
                else if(c === '"' || c === '\'') quote = c;
                j++;
            }
            var tag = text.slice(open, Math.min(j + 1, n)), parts = /^(<[\/?!]?[^\s\/>]*)([\s\S]*?)([\/?]?>)?$/.exec(tag);
            out.push(span('tag', parts[1]));
            var inside = parts[2], at = 0, attribute = /([^\s=]+)(\s*=\s*)("[^"]*"|'[^']*')?/g, a;
            while((a = attribute.exec(inside))) {
                out.push(escapeHtml(inside.slice(at, a.index)), span('attr', a[1]), escapeHtml(a[2]));
                if(a[3]) out.push(span('str', a[3]));
                at = attribute.lastIndex;
            }
            out.push(escapeHtml(inside.slice(at)));
            if(parts[3]) out.push(span('tag', parts[3]));
            i = open + tag.length;
        }
        return out.join('');
    },
    // the names of the members, the strings, the numbers and true, false and null
    highlightJSON: function(text) {
        var out = [], last = 0, match;
        var token = /("(?:[^"\\]|\\.)*")(\s*:)?|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b/g;
        while((match = token.exec(text))) {
            out.push(escapeHtml(text.slice(last, match.index)));
            if(match[1]) out.push(span(match[2] ? 'key' : 'str', match[1]), match[2] ? escapeHtml(match[2]) : '');
            else out.push(span(/^[tfn]/.test(match[0]) ? 'kw' : 'num', match[0]));
            last = token.lastIndex;
        }
        out.push(escapeHtml(text.slice(last)));
        return out.join('');
    }
};

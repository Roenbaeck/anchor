// PageView: a page to read, in a dialog like the others: About (about.html, a page of this site, whose content is shown in the
// dialog in the fonts and the theme of the modeler) and the tutorials on anchormodeling.com (another site, shown in a frame as it
// looks there, and offered in a tab of its own).
import { Actions } from './Actions.js';

export var PageView = {
    dialog: function() { return document.getElementById('pageView'); },
    url: null,
    init: function() {
        var dialog = PageView.dialog();
        if(!dialog) return;
        // Escape closes the dialog by itself (a modal <dialog>), and the browser says so a moment later
        dialog.addEventListener('close', PageView.release, false);
        // a click beside the dialog (on the dimmed page) closes it, as for the other dialogs
        dialog.addEventListener('click', function(event) { if(event.target === dialog) PageView.close(); }, false);
    },
    // options: title, url, inline (a page of this site: its body is shown in the dialog itself; else the page is in a frame)
    show: function(options) {
        var dialog = PageView.dialog(), text = document.getElementById('pageText'), frame = document.getElementById('pageFrame');
        PageView.url = options.url;
        document.getElementById('pageViewTitle').textContent = options.title;
        document.getElementById('pageOpenTab').hidden = !!options.inline;
        dialog.classList.toggle('framed', !options.inline);
        text.hidden = !options.inline;
        frame.hidden = !!options.inline;
        text.textContent = '';
        if(!dialog.open) dialog.showModal();
        Actions.stopKeyboardEvents(); // the keys of the modeler must not act while the dialog is open
        if(!options.inline) {
            frame.src = options.url;
            return Promise.resolve();
        }
        return fetch(options.url).then(function(response) {
            if(!response.ok) throw new Error(response.status + ' ' + response.statusText);
            return response.text();
        }).then(function(html) {
            if(PageView.url !== options.url || !dialog.open) return;
            var page = new DOMParser().parseFromString(html, 'text/html'), fragment = document.createDocumentFragment();
            Array.prototype.forEach.call(page.querySelectorAll('script, style, link'), function(node) { node.remove(); });
            Array.prototype.forEach.call(page.body.childNodes, function(node) { fragment.appendChild(document.importNode(node, true)); });
            // links lead out of the modeler, to a tab of their own
            Array.prototype.forEach.call(fragment.querySelectorAll('a[href]'), function(link) {
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
            });
            text.appendChild(fragment);
            text.scrollTop = 0;
            text.focus({ preventScroll: true });
        }).catch(function(error) {
            // the page could not be read here, so it is shown in the frame, as it is
            text.hidden = true;
            frame.hidden = false;
            dialog.classList.add('framed');
            frame.src = options.url;
            if(console) console.warn('The page ' + options.url + ' is shown in a frame: ' + (error && error.message || error));
        });
    },
    close: function() {
        var dialog = PageView.dialog();
        if(dialog.open) dialog.close();
        PageView.release();
    },
    // whichever way the dialog is closed, the page is let go (a frame that plays a video stops)
    release: function() {
        if(PageView.dialog().open) return;
        document.getElementById('pageText').textContent = '';
        document.getElementById('pageFrame').src = 'about:blank';
        PageView.url = null;
    },
    openTab: function() {
        if(!PageView.url) return;
        var tab = window.open(PageView.url, '_blank');
        if(tab) tab.opener = null; // the other site gets no hold on the modeler
        else Actions.notify('The browser stopped the new tab.');
    }
};

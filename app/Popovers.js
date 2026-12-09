// Popovers: the modal background behind the context menu. Pages and generated code are shown in dialogs (app/PageView.js,
// app/CodeView.js).
export function ModalBackground(message) {
    var modalBackground = document.createElement('div');
    modalBackground.setAttribute("id", "modalBackground");
    modalBackground.style.width = window.innerWidth + 'px';
    modalBackground.style.height = window.innerHeight + 'px';
    this.modalBackground = modalBackground;
    if(message) {
        var text = document.createTextNode(message);
        modalBackground.appendChild(text);
    }
    document.body.appendChild(modalBackground);
    return this;
}
ModalBackground.prototype = {
    modalBackground: null,
    close: function(event) {
        document.body.removeChild(this.modalBackground);
    }
};

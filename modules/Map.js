var MAP = {
    description: 'models from Anchor Modeling, http://www.anchormodeling.com',
    // name of the root element and resulting JSON object
    root: 'schema',
    // define 'keys' for elements that may occur more than once
    // on the same level in the XML document
    key: {
        knot: function(xml, fragment) {
            return fragment.getAttribute('mnemonic');
        },
        anchor: function(xml, fragment) {
            return fragment.getAttribute('mnemonic');
        },
        nexus: function(xml, fragment) {
            return fragment.getAttribute('mnemonic');
        },
        attribute: function(xml, fragment) {
            return fragment.getAttribute('mnemonic');
        },
        tie: function(xml, fragment) {
            var roles = xml.evaluate(
                    '*[@role]',
                    fragment,
                    null,
                    XPathResult.ORDERED_NODE_ITERATOR_TYPE, // document order
                    null
            );
            var key = '', role = roles.iterateNext();
            while(role) {
                key += role.getAttribute('type') + '_' + role.getAttribute('role');
                role = roles.iterateNext();
                if(role) key += '_';
            }
            return key;
        },
        anchorRole: function(xml, fragment) {
            return fragment.getAttribute('type') + '_' + fragment.getAttribute('role');
        },
        knotRole: function(xml, fragment) {
            return fragment.getAttribute('type') + '_' + fragment.getAttribute('role');
        },
        // Unified role element (new serialization). Backward compatible with legacy anchorRole/knotRole.
        role: function(xml, fragment) {
            // Uses same composite key logic (type + role name)
            return fragment.getAttribute('type') + '_' + fragment.getAttribute('role');
        },
        // the constraints of a tie (docs/CONSTRAINTS.md), by their place among them: 1, 2, ...
        constraint: function(xml, fragment) {
            var siblings = fragment.parentNode.childNodes, place = 0;
            for(var i = 0; i < siblings.length; i++) {
                if(siblings[i].nodeType === 1 && siblings[i].nodeName === 'constraint') place++;
                if(siblings[i] === fragment) return String(place);
            }
            return String(place + 1);
        },
        // WIP: keys sisula
        key: function(xml, fragment) {
            return fragment.getAttribute('of') + 
                   '|' +
                   fragment.getAttribute('route') + 
                   '|' +
                   fragment.getAttribute('stop');
        }
    },                
    // used to replace certain element names with others
    replacer: function(name) {
        switch(name) {
            case 'anchorRoles':
                return 'roles';
            case 'knotRoles':
                return 'roles';
            case 'nexuss': // objectifier naive plural of nexus
                return 'nexuses';
            default:
                return name;
        }
    }
};


// available node types enumeration with textual representation
var NodeType = {
    UNKNOWN:    0, '0': "Unknown",
    ANCHOR:     1, '1': "Anchor",
    KNOT:       2, '2': "Knot",
    ATTRIBUTE:  3, '3': "Attribute",
    TIE:        4, '4': "Tie",
    EDGE:       5, '5': "Edge",
    PARTITION:  6, '6': "Partition",
    IDENTIFIER: 7, '7': "Identifier",
    NEXUS:      8, '8': "Nexus",
    // "static variables" masses and charges, for example NodeType.mass[NodeType.ANCHOR]: a mass scales the pull of the
    // edges of a node, a charge how strongly it pushes nearby nodes away (an edge is pushed at its midpoint); the defaults
    // are what Reset layout settings goes back to. The masses are 2.5 times what they were (anchor 2, knot 5, attribute 3,
    // tie 5, edge 2, identifier 1, nexus 2): stronger springs keep the graph about as compact as the simplified
    // calculations did, with fewer crossing edges
    defaultMass:    [null, 5, 12.5, 7.5, 12.5, 5, null, 2.5, 5],
    defaultCharge:  [null, 1, 1, 1, 1, 4, null, 1, 1],
    mass:       null,
    charge:     null
};
NodeType.mass = NodeType.defaultMass.slice();
NodeType.charge = NodeType.defaultCharge.slice();

// the node type that the layout algorithm expects
function Node(id, x, y, type) {
    this.id = id;
    this.type = NodeType[type] ? type : 0; // check that the type is defined in NodeType
    this.xPosition = x;
    this.yPosition = y;
    this.edges = [];
}
Node.prototype = {
    id: null,
    type: null,
    xPosition: null,
    yPosition: null,
    xVelocity: 0,
    yVelocity: 0,
    velocity: 0,
    moving: true,
    unstoppable: false,
    fixed: false,
    visible: true,
    edges: null,
    stop: function() {
        this.moving = this.unstoppable;
    },
    // movement is propagated to the edges of a node
    start: function() {
        this.moving = true;
        var i = this.edges.length;
        while(i--) this.edges[i].start();
    },
    setUnstoppable: function(unstoppable) {
        this.unstoppable = unstoppable;
    },
    // "static variables"
    getMass: function() {
        return NodeType.mass[this.type];
    },
    getCharge: function() {
        return NodeType.charge[this.type];
    }
};

// an edge connects two nodes
function Edge(id, node, otherNode) {
    // assume that the control point coincide with the center point
    this.controlPoint = new Node(
        id,
        node.xPosition + (otherNode.xPosition - node.xPosition) / 2,
        node.yPosition + (otherNode.yPosition - node.yPosition) / 2
    );
    Node.call(this, id, this.controlPoint.xPosition, this.controlPoint.yPosition, NodeType.EDGE);
    this.node = node;
    this.otherNode = otherNode;
    if(node.edges.indexOf(this) < 0) node.edges.push(this);
    if(otherNode.edges.indexOf(this) < 0) otherNode.edges.push(this);
    this.edges.push(node);
    this.edges.push(otherNode);
}
Edge.prototype = {
    node: null,
    otherNode: null,
    // overload
    start: function() {
        this.moving = true;
    },
    // en edge cannot stop until its connected nodes have stopped
    stop: function() {
        this.moving = this.node.moving || this.otherNode.moving;
    }
};

// let the edge inherit from Node
extend(Edge, Node);

// a partition is a collection of nodes that itself behaves like a node, with the mass and charge of all of them
function Partition(node) {
    this.nodes = [node];
    Node.call(this, 0, node.xPosition, node.yPosition, NodeType.PARTITION);
    this.xMin = node.xPosition;
    this.yMin = node.yPosition;
    this.xMax = node.xPosition;
    this.yMax = node.yPosition;
    this.totalMass = node.getMass();
    this.totalCharge = node.getCharge();
}
Partition.prototype = {
    nodes: null,
    xMin: 0,
    yMin: 0,
    xMax: 0,
    yMax: 0,
    totalMass: 0,
    totalCharge: 0,
    getMass: function() {
        return this.totalMass;
    },
    getCharge: function() {
        return this.totalCharge;
    },
    addNode: function(node) {
        // find the center of mass in the partition
        this.xPosition =
                (this.xPosition * this.totalMass + node.xPosition * node.getMass()) /
                (this.totalMass + node.getMass());
        this.yPosition =
                (this.yPosition * this.totalMass + node.yPosition * node.getMass()) /
                (this.totalMass + node.getMass());
        if(node.xPosition < this.xMin)
            this.xMin = node.xPosition;
        else if(node.xPosition > this.xMax)
            this.xMax = node.xPosition;
        if(node.yPosition < this.yMin)
            this.yMin = node.yPosition;
        else if(node.yPosition > this.yMax)
            this.yMax = node.yPosition;
        this.totalMass += node.getMass();
        this.totalCharge += node.getCharge();
        this.nodes.push(node);
    }
};

// let the partition inherit from Node
extend(Partition, Node);

// create a singleton
var LayoutEngine = {
    // normal distance in pixels
    normalDistance: 30,
    // 8 percent damping (simulated friction); with 4 a crowded part of the graph, such as an anchor with many attributes,
    // often kept moving until the layout cooled
    damping: 0.92,
    // stopping velocity is one tenth of a pixel per second
    stoppingVelocity: 0.1,
    // the speed that a stopped node must get in one step to start again, in a small graph and in a large one (where more of
    // the nodes have stopped); the same as the stopping velocity, so that nothing sticks: a stopped node that is pushed
    // moves on, as higher thresholds left parts of a graph frozen in a tangle, or shaking
    minimumStartingVelocity: 0.1,
    maximumStartingVelocity: 0.1,
    // maximum - minimum starting velocity [set by init]
    startingVelocityDelta: 0,
    // calculated as 1/normalDistance^3, assuming that the repelling factor is -1 [set by init]
    attractionConstant: 0.00003703703704,
    // size of partitions in number of normal distances
    partitionFactor: 15,
    // the stiffness of the edges
    stiffness: 1,
    // the farthest a node moves in one step, one normal distance [set by init]; without it strong springs can throw nodes
    // ever farther apart (the pull of an edge grows with the square of its length) until the positions are no numbers
    speedLimit: 30,
    // static friction: a node that has stopped gets no velocity of its own, so it starts again only when the force on it in
    // one step is enough, and moves off with that; otherwise it builds up speed while it stands still, lurches when it
    // starts, overshoots and stops again, which can keep parts of a large graph shaking for ever (with the starting
    // velocities at the stopping velocity it makes no difference, but it keeps higher ones from making nodes lurch)
    staticFriction: true,
    // cooling: after this many steps without equilibrium (0 is never), the speed limit shrinks by coolingRate every step,
    // so that whatever still moves freezes in place (a layout that has not settled in 1500 steps, 25 seconds, is mostly
    // done; what is left is a slow drift or a wobble)
    coolingAfter: 1500,
    coolingRate: 0.99,
    // tightening: a new layout (a model without places, Randomize) starts with the springs at their normal strength, so
    // that the graph can untangle. Once it has, about a third of the way to rest (when the mean speed of the last ten steps
    // falls below tighteningSpeed), the springs grow to `tightening` times that strength over as many steps again, the
    // middle third, and stay there. Measured on random starts of the examples, this leaves about 70 % of the area, with no
    // more crossings and in no more steps than without it. Growing them later, close to rest, took half as many steps
    // again. The growth starts by half the cooling time at the latest, so that it is over before cooling begins. 1 is no
    // tightening.
    tightening: 2,
    tighteningSpeed: 1,
    // how far the springs have grown, from 0 (normal strength) to 1 (tightened). Everything but a new layout keeps it, so
    // the drawing does not swell when it is laid out again (Play, a drag, a new construct).
    tightness: 1,
    // the steps since loosen(), the step at which the springs started to grow (0 is not yet), and the last mean speeds
    looseSteps: 0,
    growingFrom: 0,
    speeds: [],
    // the steps since the layout was last in equilibrium or was started again
    unsettledSteps: 0,
    // when the layout has reached equilibrium
    equilibrium: true,
    // holds space partitions
    partitions: null,
    // size of partitions [set by init]
    partitionSize: 120,
    // the effect of the long range force
    longRangeEffect: 0.25,
    // fuzziness of the partition size (ranges between +/- fuzziness percentage of partition size); none, since a size that
    // changes every step splits a crowded part of the graph differently each time, and the jumps in the forces can keep it
    // turning for ever
    fuzziness: 0,
    // amount of fuzz [set by init]
    fuzz: 24,
    // current fuzz-operation, 0 for subtract, 1 for nothing, 2 for add [changes every iteration]
    fuzzing: 0,
    // groups: the parts of the graph that no role connects. Nothing pulls two of them together, so the push between them
    // drove them apart until cooling stopped them, and further apart each time the layout ran again. The push between two
    // groups fades as their boxes (constructs and roles, so all of their curves) move apart, and is gone when they are
    // groupMargin normal distances apart: they come to rest side by side, and no curve of one crosses the other. Measured
    // on random starts of models of two, three and eight groups, this settled in less than half the steps, without
    // cooling, in a sixth to a quarter of the area. Within a group nothing changes.
    groupMargin: 2,
    groupStamp: 0,
    // finds the groups of the nodes (node.group), and how much is left of the push between each two of them; null when
    // there is only one group
    findGroups: function(nodes) {
        var n = nodes.length, parent = new Int32Array(n), stamp = ++this.groupStamp, i, node;
        for(i = 0; i < n; i++) {
            parent[i] = i;
            nodes[i].layoutIndex = i;
            nodes[i].layoutStamp = stamp;
        }
        function find(x) {
            while(parent[x] !== x) x = parent[x] = parent[parent[x]];
            return x;
        }
        // a role joins its two ends
        for(i = 0; i < n; i++) {
            node = nodes[i];
            if(node.type !== NodeType.EDGE) continue;
            if(node.node.layoutStamp === stamp) parent[find(i)] = find(node.node.layoutIndex);
            if(node.otherNode.layoutStamp === stamp) parent[find(i)] = find(node.otherNode.layoutIndex);
        }
        var numbers = new Int32Array(n).fill(-1), boxes = [], box, root;
        for(i = 0; i < n; i++) {
            node = nodes[i];
            root = find(i);
            if(numbers[root] < 0) {
                numbers[root] = boxes.length;
                boxes.push({ xMin: node.xPosition, xMax: node.xPosition, yMin: node.yPosition, yMax: node.yPosition });
            }
            node.group = numbers[root];
            box = boxes[node.group];
            if(node.xPosition < box.xMin) box.xMin = node.xPosition;
            else if(node.xPosition > box.xMax) box.xMax = node.xPosition;
            if(node.yPosition < box.yMin) box.yMin = node.yPosition;
            else if(node.yPosition > box.yMax) box.yMax = node.yPosition;
        }
        var count = boxes.length;
        if(count < 2) return null;
        var fade = new Float64Array(count * count), margin = this.groupMargin * this.normalDistance, a, b, dx, dy;
        for(a = 0; a < count; a++) {
            fade[a * count + a] = 1;
            for(b = a + 1; b < count; b++) {
                dx = Math.max(0, boxes[a].xMin - boxes[b].xMax, boxes[b].xMin - boxes[a].xMax);
                dy = Math.max(0, boxes[a].yMin - boxes[b].yMax, boxes[b].yMin - boxes[a].yMax);
                fade[a * count + b] = fade[b * count + a] = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / margin);
            }
        }
        return { count: count, fade: fade };
    },
    init: function() {
        this.attractionConstant = 1/this.normalDistance/this.normalDistance/this.normalDistance;
        this.partitionSize = this.partitionFactor * this.normalDistance;
        this.startingVelocityDelta = this.maximumStartingVelocity - this.minimumStartingVelocity;
        this.fuzz = this.partitionSize * this.fuzziness;
        this.speedLimit = this.normalDistance;
    },
    // the layout is started again (a model is loaded, the layout is run, something is dragged): no cooling yet
    reheat: function() {
        this.unsettledSteps = 0;
    },
    // a new layout: the springs go back to their normal strength, to tighten again once the graph has untangled
    loosen: function() {
        this.tightness = 0;
        this.looseSteps = this.growingFrom = 0;
        this.speeds = [];
    },
    // a layout that is not new (a model with places): the springs are tightened from the start
    tighten: function() {
        this.tightness = 1;
    },
    // a step of a new layout, with its mean speed: the springs start to grow once the graph has untangled
    growSprings: function(speed, allFixed) {
        this.looseSteps++;
        if(!this.growingFrom) {
            this.speeds.push(speed);
            if(this.speeds.length > 10) this.speeds.shift();
            var mean = 0;
            for(var i = 0; i < this.speeds.length; i++) mean += this.speeds[i] / this.speeds.length;
            if((this.speeds.length === 10 && mean < this.tighteningSpeed) ||
                    (this.coolingAfter > 0 && this.looseSteps >= this.coolingAfter / 2))
                this.growingFrom = this.looseSteps;
        }
        else
            this.tightness = Math.min(1, (this.looseSteps - this.growingFrom) / this.growingFrom);
        // nothing can move, so there is nothing to tighten
        if(allFixed) this.tightness = 1;
    },
    // use our own squaring algorithm rather than Math.pow
    square: function(value) {
        return value * value;
    },
    euclideanDistance: function(node, otherNode) {
        var d = Math.sqrt(this.square(otherNode.xPosition - node.xPosition) +
                this.square(otherNode.yPosition - node.yPosition));
        if(d !== 0) return d;
        // two particles on top of each other: a free one is moved a pixel aside, a fixed one never
        if(!node.fixed) node.xPosition += 1;
        return 1;
    },

    xStiffness: function(node, otherNode, multiplier) {
        return multiplier * (otherNode.xPosition - node.xPosition);
    },

    yStiffness: function(node, otherNode, multiplier) {
        return multiplier * (otherNode.yPosition - node.yPosition);
    },

    // create the square of influence
    createSquare: function(node, offset) {
        return {
            xMin: node.xPosition - offset,
            xMax: node.xPosition + offset,
            yMin: node.yPosition - offset,
            yMax: node.yPosition + offset
        };
    },
    // check if a node falls within the square of influence
    withinSquare: function(otherNode, square) {
        return  otherNode.xPosition >= square.xMin &&
                otherNode.xPosition <= square.xMax &&
                otherNode.yPosition >= square.yMin &&
                otherNode.yPosition <= square.yMax;
    },

    layout: function(nodes) {
        this.equilibrium = false;

        var i, j, k, node, otherNode, edge, curvature, speed;
        // the strength of the springs in this step
        var attraction = this.attractionConstant * (1 + (this.tightening - 1) * this.tightness);
        var numberOfNodes = nodes.length;
        var numberOfStoppedNodes = 0, numberOfFixedNodes = 0;
        // the speed limit of this step, which shrinks once the layout has cooled for long enough
        this.unsettledSteps++;
        var speedLimit = this.speedLimit;
        if(this.coolingAfter > 0 && this.unsettledSteps > this.coolingAfter)
            speedLimit *= Math.pow(this.coolingRate, this.unsettledSteps - this.coolingAfter);

        // the groups of the graph, and what is left of the push between them (none of this when there is one group)
        var groups = this.findGroups(nodes), G = groups ? groups.count : 1, fade = groups ? groups.fade : null;
        // set up partitions
        this.partitions = {}; // faster than Object.create(null) for some reason
        this.fuzzing = (this.fuzzing + 1) % 3;
        var key, otherKey, partition, otherPartition, xPosition, yPosition, size;
        size = this.partitionSize - this.fuzz + this.fuzzing * this.fuzz;
        i = nodes.length;
        while(i--) {
            node = nodes[i];
            // count the number of stopped nodes
            xPosition = Math.floor(node.xPosition / size);
            yPosition = Math.floor(node.yPosition / size);
            key = xPosition.toString();
            key += '|';
            key += yPosition.toString();
            partition = this.partitions[key];
            if(!partition) {
                partition = new Partition(node);
                this.partitions[key] = partition;
            }
            else {
                partition.addNode(node);
            }
            // the charge of each group in the partition, and the push on each of them
            if(groups) {
                if(!partition.groupCharge) {
                    partition.groupCharge = new Float64Array(G);
                    partition.groupPush = new Float64Array(2 * G);
                    partition.groupList = [];
                }
                if(!partition.groupCharge[node.group]) partition.groupList.push(node.group);
                partition.groupCharge[node.group] += node.getCharge();
            }
            if(!node.moving || node.fixed) numberOfStoppedNodes++;
            if(node.fixed) numberOfFixedNodes++;
        }
        var keys = Object.keys(this.partitions);
        // calculate the velocity of the partitions: the push that partition A gets from B is the charge of B, and each node in
        // A takes it times its own charge, so that all of A gets (charge of A) x (charge of B), which is also what all of B gets
        // from A; when every node took the whole push of its partition, by the charges of both, a crowded partition got far
        // more than it gave, and the whole graph drifted towards it
        k = keys.length;
        while(k--) {
            key = keys[k];
            partition = this.partitions[key];
            j = keys.length;
            while(j--) {
                otherKey = keys[j];
                if(key !== otherKey) {
                    otherPartition = this.partitions[otherKey];
                    var d2 = this.square(this.euclideanDistance(partition, otherPartition));
                    if(groups) {
                        // each group in A is pushed by each group in B, by what is left of the push between the two
                        var ex = (partition.xPosition - otherPartition.xPosition) / d2;
                        var ey = (partition.yPosition - otherPartition.yPosition) / d2;
                        for(var ga = 0; ga < partition.groupList.length; ga++) {
                            var a = partition.groupList[ga], q = 0;
                            for(var gb = 0; gb < otherPartition.groupList.length; gb++) {
                                var b = otherPartition.groupList[gb];
                                q += fade[a * G + b] * otherPartition.groupCharge[b];
                            }
                            partition.groupPush[2 * a] += q * ex;
                            partition.groupPush[2 * a + 1] += q * ey;
                        }
                    }
                    else {
                        partition.xVelocity += otherPartition.totalCharge * (partition.xPosition - otherPartition.xPosition) / d2;
                        partition.yVelocity += otherPartition.totalCharge * (partition.yPosition - otherPartition.yPosition) / d2;
                    }
                }
            }
        }
        var energy = 0;
        k = keys.length;
        while(k--) {
            key = keys[k];
            partition = this.partitions[key];
            i = partition.nodes.length;
            while(i--) {
                node = partition.nodes[i];
                // a node that stands still has no velocity to build on: what it gets in this step decides whether it starts
                if(this.staticFriction && !node.moving)
                    node.xVelocity = node.yVelocity = 0;
                // add the long range effect from other partitions, somewhat weakened, times the node's own charge
                if(groups) {
                    node.xVelocity += this.longRangeEffect * node.getCharge() * partition.groupPush[2 * node.group];
                    node.yVelocity += this.longRangeEffect * node.getCharge() * partition.groupPush[2 * node.group + 1];
                }
                else {
                    node.xVelocity += this.longRangeEffect * node.getCharge() * partition.xVelocity;
                    node.yVelocity += this.longRangeEffect * node.getCharge() * partition.yVelocity;
                }
                j = partition.nodes.length;
                while(j--) {
                    if(i !== j) {
                        otherNode = partition.nodes[j];
                        // for nodes in the same partition add the repelling velocity
                        var dx = node.xPosition - otherNode.xPosition, dy = node.yPosition - otherNode.yPosition;
                        d2 = this.square(this.euclideanDistance(node, otherNode));
                        var charge = (node.getCharge() + otherNode.getCharge()) / 2;
                        if(groups && node.group !== otherNode.group) charge *= fade[node.group * G + otherNode.group];
                        node.xVelocity += charge * dx / d2;
                        node.yVelocity += charge * dy / d2;
                    }
                }
                // for edges apply bending force (straightens out edges)
                if(node.type === NodeType.EDGE && node.otherNode.visible && node.node.visible) {
                    // update the control point
                    node.controlPoint.xPosition = 2 * node.xPosition -
                            node.node.xPosition / 2 - node.otherNode.xPosition / 2;
                    node.controlPoint.yPosition = 2 * node.yPosition -
                            node.node.yPosition / 2 - node.otherNode.yPosition / 2;
                    // curvature is higher for a very bent edge (nodes close together)
                    curvature = this.stiffness / this.euclideanDistance(node.node, node.otherNode);
                    // attract the edge mid point to the control point
                    node.xVelocity -= this.xStiffness(node, node.controlPoint, curvature);
                    node.yVelocity -= this.yStiffness(node, node.controlPoint, curvature);
                }
                // for nodes, add the attracting velocity from all edges
                j = node.edges.length;
                while (j--) {
                    edge = node.edges[j];
                    if (edge.visible) {
                        var pull = (node.getMass() + edge.getMass()) / 2 * attraction;
                        dx = edge.xPosition - node.xPosition;
                        var distance = this.euclideanDistance(node, edge);
                        node.xVelocity += pull * dx * distance / node.edges.length;
                        node.yVelocity += pull * (edge.yPosition - node.yPosition) * distance / node.edges.length;
                    }
                }
                // apply damping
                node.xVelocity *= this.damping;
                node.yVelocity *= this.damping;
                // and the speed limit, which keeps the direction
                speed = Math.sqrt(node.xVelocity * node.xVelocity + node.yVelocity * node.yVelocity);
                if(speed > speedLimit) {
                    node.xVelocity *= speedLimit / speed;
                    node.yVelocity *= speedLimit / speed;
                }
                node.velocity = Math.abs(node.xVelocity) + Math.abs(node.yVelocity);
                // check to see if the node has stopped moving
                if(node.velocity <= this.stoppingVelocity) {
                    node.stop();
                    node.velocity = node.xVelocity = node.yVelocity = 0; // zero velocity
                }
                // the more nodes that have stopped, the larger the starting velocity must be
                else if(node.velocity >= this.minimumStartingVelocity +
                        this.startingVelocityDelta * numberOfStoppedNodes / numberOfNodes)
                    node.start();
                // If connected endpoints moved directly (for example via drag),
                // wake the edge even when current velocity is low so it redraws in sync.
                if(node.type === NodeType.EDGE) {
                    var midX = (node.node.xPosition + node.otherNode.xPosition) / 2;
                    var midY = (node.node.yPosition + node.otherNode.yPosition) / 2;
                    if(Math.abs(node.xPosition - midX) > 0.01 || Math.abs(node.yPosition - midY) > 0.01)
                        node.start();
                }
                // if the node is moving and not fixed then calculate the new position
                if(node.moving && !node.fixed) {
                    energy += node.velocity;
                    node.xPosition += node.xVelocity;
                    node.yPosition += node.yVelocity;
                }
            }
        }
        // in equilibrium when the nodes that move do so slower than the stopping velocity on average, and also when there are
        // nodes but none of them moves, for example when all are fixed (0 is not less than 0, so that kept the engine running
        // for ever); an empty model is left as it was, with the engine running until a model comes in. While the springs grow
        // it is not, even if everything stands still for a moment: they pull it on.
        if(this.tightness < 1)
            this.growSprings(numberOfNodes ? energy / numberOfNodes : 0, numberOfNodes > 0 && numberOfFixedNodes === numberOfNodes);
        if(numberOfNodes > 0 && this.tightness >= 1 && energy <= (numberOfNodes - numberOfStoppedNodes) * this.stoppingVelocity) {
            this.equilibrium = true;
            this.unsettledSteps = 0;
        }
    }
};

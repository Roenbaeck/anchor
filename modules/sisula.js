// sisula.js — the Sisula template renderer (dialect B: declarative, JSON bindings, no eval).
// Canonical source; runs unchanged as a Snowflake JavaScript UDF, in browsers, in Node and in
// ES5 hosts such as Jint. Keep it ES5. Originally ported from sisula-mssql/clr/SisulaRenderer.cs,
// which is maintained separately and must track this file. See docs/LANGUAGE.md.

var RE_FOREACH = /^\s*\$\/\s*foreach\s+(\w+)\s+in\s+(.+?)\s*$/i;
var INLINE_FOREACH_HEAD = "\\$\\/\\s*foreach\\s+(\\w+)\\s+in\\s+(.+?)\\s+";
var INLINE_FOREACH_BODY = "(.*?)\\$\\/\\s*endfor";
var RE_FOREACH_INLINE = new RegExp("^(\\s*" + INLINE_FOREACH_HEAD + ")" + INLINE_FOREACH_BODY + "\\s*$", "i");
var INLINE_DIRECTIVE_SOURCE = "(" + INLINE_FOREACH_HEAD + ")" + INLINE_FOREACH_BODY +
    "|(\\$\\/\\s*if\\s+)(.*?)\\$\\/\\s*endif\\s*";
var RE_ENDFOR = /^\s*\$\/\s*endfor\s*$/i;
var RE_IF = /^\s*\$\/\s*if\s+(.+?)\s*$/i;
var RE_ENDIF = /^\s*\$\/\s*endif\s*$/i;
var RE_ELSE = /^\s*\$\/\s*else\s*$/i;
var RE_ELIF = /^\s*\$\/\s*elif\s+(.+?)\s*$/i;
// A line guard, "<content> $/ when <condition>": the content (without the spaces before the guard) and the condition.
var RE_WHEN = /^([\s\S]*?)[ \t]*\$\/[ \t]*when\b([\s\S]*)$/i;
var RE_HAS_WHEN = /\$\/\s*when\b/i;
// Fragments: "$/ define <name>" ... "$/ enddefine", and "$/ use <name>" where the lines are wanted.
var RE_DEFINE_ANY = /^\s*\$\/\s*define\b/i;
var RE_DEFINE = /^\s*\$\/\s*define\s+(\w+)\s*$/i;
var RE_ENDDEFINE = /^\s*\$\/\s*enddefine\s*$/i;
var RE_USE_ANY = /^\s*\$\/\s*use\b/i;
var RE_USE = /^\s*\$\/\s*use\s+(\w+)\s*$/i;
var RE_COMMENT_LINE = /^\s*\$-.*$/;
var RE_INLINE_COMMENT = /\$-.*?-\$/g;

// Use an ES5 pattern for Unicode letters and decimal digits, even in hosts without \p{...}.
var PATH_SEGMENT = "(?:" + pathCharacterPattern() + ")+(?:\\[[0-9]+\\])?";
var PATH_SOURCE = PATH_SEGMENT + "(?:\\." + PATH_SEGMENT + ")*(?:\\(\\))?";
// In a condition two adjacent quote-delimited spans also cover a doubled quote inside a string.
// A branch is a string literal or a path. Recognize malformed branches in a closed token too, but
// leave ordinary ${...} text alone.
var STRING_SOURCE = '"(?:[^"\\r\\n]|"")*"';
var BRANCH_SOURCE = '(?:' + STRING_SOURCE + '|' + PATH_SOURCE + ')';
var CONDITIONAL_SOURCE = '\\$\\{((?:[^"{}?\\r\\n]|"[^"\\r\\n]*")*)\\?' +
    '(?:[ \\t]*(' + BRANCH_SOURCE + ')[ \\t]*(?::[ \\t]*(' + BRANCH_SOURCE + ')[ \\t]*)?|[^{}\\r\\n]*)\\}\\$';
var RE_CONDITIONAL = new RegExp(CONDITIONAL_SOURCE, "g");
var TOKEN_PATTERN = new RegExp(
    "\\$'(" + PATH_SOURCE + ")'\\$" +
    "|\\$\\|(" + PATH_SOURCE + ")\\|\\$" +
    "|\\$\\{?(" + PATH_SOURCE + ")\\}?\\$" +
    "|" + CONDITIONAL_SOURCE, "g");

var RE_FUNC_CALL = /^(\w+)\s*\(([\s\S]*)\)$/;
var RE_METHOD_CALL = /^(\w+)\.(first|last|index|count)\s*\(\s*\)\s*$/i;
var RE_PATH_PROP = /^(\w+)\.(.+)$/;
// Negation of one term: "not x" or "!x". Binds tighter than and/or; "!=" is a comparison, not a negation.
var RE_NOT = /^(?:not\s+|!(?!=)\s*)([\s\S]+)$/i;

// Longest first: ">=" and "<=" contain "=", so "=" must be tried after them, and ">" and "<" last.
var COMPARISON_OPS = ["==", "!=", ">=", "<=", "=", ">", "<"];

// The fragments of the template being rendered, by name, and the names of those being used (to refuse a fragment that
// uses itself). A fragment belongs to one call of sisulate.
var fragments = null;
var fragmentsInUse = null;

function sisulate(template, bindings) {
    if (template == null) return null;
    var ctx = parseJSON(bindings || "{}");
    var outerFragments = fragments, outerInUse = fragmentsInUse;
    fragments = {};
    fragmentsInUse = [];
    try {
        return render(template, ctx);
    } finally {
        fragments = outerFragments;
        fragmentsInUse = outerInUse;
    }
}

function render(tpl, ctx, loopVars) {
    if (!tpl) return "";
    var syntax = tpl.indexOf("/*~") < 0 ? tpl : directiveView(tpl);
    if (syntax.indexOf("/*~") < 0 && loopVars === undefined) {
        return renderScript(tpl, ctx, null);
    }
    return renderBlocks(tpl, ctx, loopVars || null, syntax);
}

// Structural markers inside a conditional token are data. Match directives on this view,
// then slice the original source at the same offsets; the view is never rendered.
function directiveView(text) {
    if (text.indexOf("${") < 0 || text.indexOf("?") < 0) return text;
    return text.replace(RE_CONDITIONAL, function (token) {
        return new Array(token.length + 1).join("_");
    });
}

function renderBlocks(tpl, ctx, loopVars, syntax) {
    if (!tpl) return "";
    var sb = [];
    var i = 0;
    while (i < tpl.length) {
        var open = syntax.indexOf("/*~", i);
        if (open < 0) {
            sb.push(tpl.substring(i));
            break;
        }
        if (open > i) sb.push(tpl.substring(i, open));

        var pos = open + 3;
        var depth = 1;
        while (pos < tpl.length && depth > 0) {
            var nextOpen = syntax.indexOf("/*~", pos);
            var nextClose = syntax.indexOf("~*/", pos);
            if (nextClose < 0) {
                sb.push(tpl.substring(open));
                i = tpl.length;
                return sb.join("");
            }
            if (nextOpen >= 0 && nextOpen < nextClose) {
                depth++;
                pos = nextOpen + 3;
            } else {
                depth--;
                pos = nextClose + 3;
            }
        }
        var close = pos - 3;
        if (depth === 0) {
            var blockContent = tpl.substring(open + 3, close);
            sb.push(renderBlock(blockContent, ctx, loopVars));
            i = close + 3;
        } else {
            sb.push(tpl.substring(open));
            i = tpl.length;
        }
    }
    return sb.join("");
}

function renderBlock(block, ctx, loopVars) {
    return renderScript(block, ctx, loopVars);
}

// A line opens a block only when the directive is alone on it. "$/ if c A $/ endif" and
// "$/ foreach x in xs A $/ endfor" close on the same line, so they are inline and must not change
// the nesting depth while a block's body is being scanned for its end.
function opensBlockIf(line) {
    return RE_IF.test(line) && !/\$\/\s*endif/i.test(line);
}

function opensBlockForeach(line) {
    return RE_FOREACH.test(line) && !/\$\/\s*endfor/i.test(line);
}

// "<content> $/ when <condition>" (found on the directive view of the line, so that a guard written in the literal of a
// conditional token is text): the content, without the guard and the spaces before it, and the condition. A guard decides
// on a line of content: a guard without a condition, or on a directive, is an error.
function splitLineGuard(line, syntax) {
    var m = RE_WHEN.exec(syntax);
    var content = line.substring(0, m[1].length);
    var condition = line.substring(line.length - m[2].length).trim();
    if (!condition) throw new Error('Sisula: a line guard "$/ when" needs a condition: ' + line.trim());
    var contentSyntax = syntax.substring(0, m[1].length);
    if (opensBlockIf(contentSyntax) || opensBlockForeach(contentSyntax) || RE_ELSE.test(contentSyntax) || RE_ELIF.test(contentSyntax) ||
        RE_ENDIF.test(contentSyntax) || RE_ENDFOR.test(contentSyntax) || RE_DEFINE_ANY.test(contentSyntax) || RE_ENDDEFINE.test(contentSyntax)) {
        throw new Error('Sisula: a line guard "$/ when" decides on a line of content, not on a directive: ' + line.trim());
    }
    return { content: content, condition: condition };
}

function stripInlineComments(line, syntax) {
    if (line === syntax) return line.replace(RE_INLINE_COMMENT, "");
    var parts = [], end = 0, m;
    RE_INLINE_COMMENT.lastIndex = 0;
    while ((m = RE_INLINE_COMMENT.exec(syntax)) !== null) {
        parts.push(line.substring(end, m.index));
        end = m.index + m[0].length;
    }
    return parts.join("") + line.substring(end);
}

function renderScript(text, ctx, loopVars) {
    if (!text) return "";
    var sb = [];
    var pos = 0;

    while (pos < text.length) {
        var lineEnd = text.indexOf("\n", pos);
        var hasNewline = lineEnd >= 0;
        var lineStop = hasNewline ? lineEnd : text.length;
        var lineStopTrim = lineStop;
        if (lineStopTrim > pos && text[lineStopTrim - 1] === "\r") lineStopTrim--;
        var line = text.substring(pos, lineStopTrim);

        if (RE_COMMENT_LINE.test(line)) {
            pos = hasNewline ? (lineEnd + 1) : text.length;
            continue;
        }

        var syntax = directiveView(line);
        if (syntax.indexOf("$-") >= 0) {
            line = stripInlineComments(line, syntax);
            syntax = directiveView(line);
        }

        // A line guard keeps its line, without the guard, when the condition holds, and leaves it out, newline and all,
        // when it does not.
        if (RE_HAS_WHEN.test(syntax)) {
            var guard = splitLineGuard(line, syntax);
            if (!evalConditionInContext(guard.condition, ctx, loopVars)) {
                pos = hasNewline ? (lineEnd + 1) : text.length;
                continue;
            }
            line = guard.content;
            syntax = directiveView(line);
        }

        // "$/ define <name>" ... "$/ enddefine": the lines are kept under the name, not rendered here
        if (RE_DEFINE_ANY.test(syntax)) {
            var mDefine = RE_DEFINE.exec(line);
            if (!mDefine) throw new Error('Sisula: expected "$/ define <name>": ' + line.trim());
            pos = hasNewline ? (lineEnd + 1) : text.length;
            var defineStart = pos, defineEnd = -1;
            while (pos < text.length) {
                var nextLineEnd = text.indexOf("\n", pos);
                var nl = nextLineEnd >= 0;
                var stop = nl ? nextLineEnd : text.length;
                var stopTrim = stop;
                if (stopTrim > pos && text[stopTrim - 1] === "\r") stopTrim--;
                var innerLine = text.substring(pos, stopTrim);
                if (RE_DEFINE_ANY.test(innerLine)) throw new Error('Sisula: a fragment is defined inside the fragment "' + mDefine[1] + '": ' + innerLine.trim());
                if (RE_ENDDEFINE.test(innerLine)) {
                    defineEnd = pos;
                    pos = nl ? (nextLineEnd + 1) : text.length;
                    break;
                }
                pos = nl ? (nextLineEnd + 1) : text.length;
            }
            if (defineEnd < 0) throw new Error('Sisula: "$/ define ' + mDefine[1] + '" has no "$/ enddefine".');
            fragments[mDefine[1]] = text.substring(defineStart, defineEnd);
            continue;
        }
        if (RE_ENDDEFINE.test(syntax)) throw new Error('Sisula: "$/ enddefine" without "$/ define".');
        // "$/ use <name>": the lines of the fragment, rendered here with the variables that are in scope here
        if (RE_USE_ANY.test(syntax)) {
            var mUse = RE_USE.exec(line);
            if (!mUse) throw new Error('Sisula: expected "$/ use <name>": ' + line.trim());
            var fragmentName = mUse[1];
            if (!fragments || !Object.prototype.hasOwnProperty.call(fragments, fragmentName)) {
                throw new Error('Sisula: unknown fragment "' + fragmentName + '" (a fragment is defined with "$/ define" before it is used).');
            }
            if (fragmentsInUse.indexOf(fragmentName) >= 0) throw new Error('Sisula: the fragment "' + fragmentName + '" uses itself.');
            fragmentsInUse.push(fragmentName);
            try {
                sb.push(renderScript(fragments[fragmentName], ctx, loopVars));
            } finally {
                fragmentsInUse.pop();
            }
            pos = hasNewline ? (lineEnd + 1) : text.length;
            continue;
        }

        var mForInline = RE_FOREACH_INLINE.exec(syntax);
        if (mForInline) {
            pos = hasNewline ? (lineEnd + 1) : text.length;
            var rendered = renderInlineForeachMatch(mForInline, line, ctx, loopVars);
            sb.push(rendered);
            if (hasNewline) sb.push("\n");
            continue;
        }

        var mFor = RE_FOREACH.exec(line);
        if (mFor) {
            pos = hasNewline ? (lineEnd + 1) : text.length;
            var bodyStart = pos;
            var depth = 1;
            while (pos < text.length && depth > 0) {
                var nextLineEnd = text.indexOf("\n", pos);
                var nl = nextLineEnd >= 0;
                var stop = nl ? nextLineEnd : text.length;
                var stopTrim = stop;
                if (stopTrim > pos && text[stopTrim - 1] === "\r") stopTrim--;
                var innerLine = text.substring(pos, stopTrim);

                if (opensBlockForeach(directiveView(innerLine))) depth++;
                else if (RE_ENDFOR.test(innerLine)) {
                    depth--;
                    if (depth === 0) {
                        pos = nl ? (nextLineEnd + 1) : text.length;
                        break;
                    }
                }

                if (depth > 0) {
                    pos = nl ? (nextLineEnd + 1) : text.length;
                }
            }
            var body = text.substring(bodyStart, pos);

            var varName = mFor[1];
            var spec = mFor[2].trim();
            var parsed = parseForeachSpec(spec);
            var items = prepareForeachItems(ctx, loopVars, parsed.path, parsed.whereExpr, parsed.orderPath, parsed.orderDesc, varName);

            for (var idx = 0, n = items.length; idx < n; idx++) {
                var itemObj = items[idx];
                var childVars = loopVars ? cloneLoopVars(loopVars) : {};
                childVars[varName] = itemObj;
                childVars["__LOOP__" + varName] = {
                    index: idx,
                    count: n,
                    first: idx === 0,
                    last: idx === n - 1
                };
                sb.push(renderScript(body, ctx, childVars));
            }
            continue;
        }

        if (RE_ENDFOR.test(line)) {
            pos = hasNewline ? (lineEnd + 1) : text.length;
            continue;
        }
        if (RE_ENDIF.test(line)) {
            pos = hasNewline ? (lineEnd + 1) : text.length;
            continue;
        }

        if (opensBlockIf(syntax)) {
            var mIf = RE_IF.exec(line);
            pos = hasNewline ? (lineEnd + 1) : text.length;
            var bodyStart = pos;
            var depth = 1;
            var elseFound = false;
            var trueBodyEnd = -1;
            var elseBodyStart = -1;
            var endIfStart = -1;
            var elifs = [];
            while (pos < text.length && depth > 0) {
                var nextLineEnd = text.indexOf("\n", pos);
                var nl = nextLineEnd >= 0;
                var stop = nl ? nextLineEnd : text.length;
                var stopTrim = stop;
                if (stopTrim > pos && text[stopTrim - 1] === "\r") stopTrim--;
                var innerLine = text.substring(pos, stopTrim);

                if (opensBlockIf(directiveView(innerLine))) depth++;
                else if (depth === 1 && RE_ELIF.test(innerLine)) {
                    if (elseFound) throw new Error('Sisula: "$/ elif" after "$/ else": ' + innerLine.trim());
                    if (elifs.length) elifs[elifs.length - 1].end = pos;
                    else trueBodyEnd = pos;
                    var elifCondition = RE_ELIF.exec(innerLine)[1].trim();
                    pos = nl ? (nextLineEnd + 1) : text.length;
                    elifs.push({ condition: elifCondition, start: pos, end: -1 });
                    continue;
                } else if (depth === 1 && RE_ELSE.test(innerLine)) {
                    elseFound = true;
                    if (!elifs.length) trueBodyEnd = pos;
                    else if (elifs[elifs.length - 1].end < 0) elifs[elifs.length - 1].end = pos;
                    pos = nl ? (nextLineEnd + 1) : text.length;
                    elseBodyStart = pos;
                    continue;
                } else if (RE_ENDIF.test(innerLine)) {
                    depth--;
                    if (depth === 0) {
                        endIfStart = pos;
                        pos = nl ? (nextLineEnd + 1) : text.length;
                        break;
                    }
                }

                if (depth > 0) {
                    pos = nl ? (nextLineEnd + 1) : text.length;
                }
            }
            if (endIfStart < 0) endIfStart = pos;
            if (elifs.length && elifs[elifs.length - 1].end < 0) elifs[elifs.length - 1].end = endIfStart;
            if (!elseFound && !elifs.length) trueBodyEnd = endIfStart;
            else if (trueBodyEnd < 0) trueBodyEnd = endIfStart;

            var trueBody = text.substring(bodyStart, trueBodyEnd);
            var elseBody = "";
            if (elseFound && elseBodyStart >= 0) {
                elseBody = text.substring(elseBodyStart, endIfStart);
            }

            // the conditions are tested in order, and the first that holds decides
            var condition = mIf[1].trim();
            var branchBody = null;
            if (evalConditionInContext(condition, ctx, loopVars)) branchBody = trueBody;
            for (var elifIndex = 0; branchBody === null && elifIndex < elifs.length; elifIndex++) {
                var elif = elifs[elifIndex];
                if (evalConditionInContext(elif.condition, ctx, loopVars)) branchBody = text.substring(elif.start, elif.end);
            }
            if (branchBody === null) branchBody = elseBody;
            if (branchBody) {
                sb.push(renderScript(branchBody, ctx, loopVars));
            }
            continue;
        }

        sb.push(renderContent(line, ctx, loopVars, true));
        if (hasNewline) sb.push("\n");
        pos = hasNewline ? (lineEnd + 1) : text.length;
    }

    return sb.join("");
}

function parseForeachSpec(spec) {
    var whereExpr = null;
    var orderPath = null;
    var orderDesc = false;
    var path = spec;
    if (!spec) return { path: "", whereExpr: null, orderPath: null, orderDesc: false };

    var specLower = spec.toLowerCase();
    var obIdx = specLower.lastIndexOf(" order by ");
    var left = spec;
    if (obIdx >= 0) {
        left = spec.substring(0, obIdx).trimRight ? spec.substring(0, obIdx).trimRight() : rtrim(spec.substring(0, obIdx));
        var right = spec.substring(obIdx + 10).trim();
        if (right) {
            var parts = right.split(/\s+/);
            if (parts.length > 0) {
                orderPath = parts[0];
                if (parts.length > 1) {
                    orderDesc = parts[1].toLowerCase() === "desc";
                }
            }
        }
    }
    var wIdx = left.toLowerCase().lastIndexOf(" where ");
    if (wIdx >= 0) {
        path = rtrim(left.substring(0, wIdx));
        whereExpr = left.substring(wIdx + 7).trim();
    } else {
        path = left.trim();
    }
    return { path: path, whereExpr: whereExpr, orderPath: orderPath, orderDesc: orderDesc };
}

function prepareForeachItems(ctx, loopVars, path, whereExpr, orderPath, orderDesc, varName) {
    var items = enumerateJsonArray(ctx, loopVars, path);
    if (whereExpr) {
        items = items.filter(function (it) {
            return evalConditionOnItem(it, varName, whereExpr, loopVars);
        });
    }
    if (orderPath) {
        items.sort(function (a, b) {
            var ka = getOrderKey(a, varName, orderPath);
            var kb = getOrderKey(b, varName, orderPath);
            var cmp = 0;
            if (ka === null && kb === null) cmp = 0;
            else if (ka === null) cmp = 1;
            else if (kb === null) cmp = -1;
            else {
                var da = parseFloat(ka);
                var db = parseFloat(kb);
                if (!isNaN(da) && !isNaN(db) && String(ka).trim() === String(da) && String(kb).trim() === String(db)) {
                    cmp = da < db ? -1 : (da > db ? 1 : 0);
                } else {
                    var lowerA = (ka || "").toLowerCase();
                    var lowerB = (kb || "").toLowerCase();
                    if (lowerA < lowerB) cmp = -1;
                    else if (lowerA > lowerB) cmp = 1;
                    else cmp = 0;
                }
            }
            return orderDesc ? -cmp : cmp;
        });
    }
    return items;
}

function enumerateJsonArray(ctx, loopVars, path) {
    var list = [];
    if (!ctx) ctx = {};
    var baseObj = ctx;
    var innerPath = path;

    if (loopVars) {
        for (var v in loopVars) {
            if (v.indexOf("__LOOP__") === 0) continue;
            if (path === v) {
                baseObj = loopVars[v];
                innerPath = "$";
                break;
            }
            if (path.indexOf(v + ".") === 0) {
                baseObj = loopVars[v];
                innerPath = path.substring(v.length + 1);
                break;
            }
        }
    }
    var arr = resolvePathValue(baseObj, innerPath);
    if (Array.isArray(arr)) {
        for (var i = 0; i < arr.length; i++) {
            list.push(arr[i]);
        }
    }
    return list;
}

function getOrderKey(itemObj, varName, orderPath) {
    if (!orderPath) return null;
    var inner;
    if (orderPath.indexOf(varName + ".") === 0) inner = orderPath.substring(varName.length + 1);
    else if (orderPath === varName) inner = "";
    else inner = orderPath;
    var val = inner === "" ? stringify(itemObj) : resolvePathValue(itemObj, inner);
    if (val === null || val === undefined) return null;
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
}

function isArray(v) {
    return Object.prototype.toString.call(v) === "[object Array]";
}

// A path reaches only what the JSON itself holds: the properties of an object and, by index, the
// elements of an array. The members every JavaScript value has (length, constructor, toString)
// are not data, and a host that reads the JSON with another tool, such as SQL Server's JSON
// functions, cannot see them. Reading them here would let a template work in one host only.
function memberOf(obj, name) {
    if (obj === null || typeof obj !== "object" || isArray(obj)) return undefined;
    return Object.prototype.hasOwnProperty.call(obj, name) ? obj[name] : undefined;
}

function elementOf(arr, index) {
    if (!isArray(arr) || index !== index || index < 0 || index >= arr.length) return undefined;
    return arr[index];
}

function resolvePathValue(obj, path) {
    if (obj === null || obj === undefined) return null;
    if (!path || path === "$") return obj;
    var segments = splitPath(path);
    var current = obj;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        if (current === null || current === undefined) return null;
        if (typeof current !== "object") return null;
        current = memberOf(current, seg.name);
        if (seg.index !== null && current !== undefined && current !== null) {
            current = elementOf(current, seg.index);
        }
    }
    if (current === undefined) return null;
    return current;
}

function splitPath(path) {
    if (!path || path === "$") return [];
    var segments = [];
    var parts = path.split(".");
    for (var i = 0; i < parts.length; i++) {
        var part = parts[i];
        if (!part) continue;
        var bracketIdx = part.indexOf("[");
        if (bracketIdx >= 0) {
            var name = part.substring(0, bracketIdx);
            var idxStr = part.substring(bracketIdx + 1, part.indexOf("]", bracketIdx));
            var idx = parseInt(idxStr, 10);
            segments.push({ name: name, index: idx });
        } else {
            segments.push({ name: part, index: null });
        }
    }
    return segments;
}

function resolvePath(ctx, loopVars, path) {
    try {
        var metaValue = resolveLoopMetadataToken(loopVars, path);
        if (metaValue !== null) return metaValue;

        if (loopVars) {
            for (var v in loopVars) {
                var itemObj = loopVars[v] || {};
                if (v.indexOf("__LOOP__") === 0) {
                    var lname = v.substring(8);
                    var p = endsWith(path, "()") ? path.substring(0, path.length - 2) : path;
                    if (p === lname + ".index") return String(itemObj.index);
                    if (p === lname + ".count") return String(itemObj.count);
                    if (p === lname + ".first") return String(itemObj.first);
                    if (p === lname + ".last") return String(itemObj.last);
                    continue;
                }
                if (path === v) {
                    return stringifyScalar(itemObj);
                }
                if (path.indexOf(v + ".") === 0) {
                    var innerPath = path.substring(v.length + 1);
                    if (endsWith(innerPath, "()")) innerPath = innerPath.substring(0, innerPath.length - 2);
                    var val = resolvePathValue(itemObj, innerPath);
                    return stringifyScalar(val);
                }
            }
        }

        var val = resolvePathValue(ctx, path);
        return stringifyScalar(val);
    } catch (e) {
        return "";
    }
}

function stringifyScalar(val) {
    if (val === null || val === undefined) return "";
    if (typeof val === "string") return val;
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    return JSON.stringify(val);
}

function stringify(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === "string") return val;
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    return JSON.stringify(val);
}

// Quote a value as a Snowflake string literal. Doubling the single quote is not enough:
// a backslash starts an escape sequence, a literal newline breaks the generated line, and
// an embedded pair of dollars would close the procedure body. Every escape used here was
// verified against Snowflake: \\ is a backslash, '' a quote, \n \r newlines, \x24 a dollar.
function sqlLiteral(val) {
    if (val === null || val === undefined) return "''";
    var s = String(val);
    // Backslashes first, so the escapes introduced below are not escaped again.
    s = s.replace(/\\/g, "\\\\");
    s = s.replace(/'/g, "''");
    s = s.replace(/\r/g, "\\r");
    s = s.replace(/\n/g, "\\n");
    s = s.replace(/\$/g, "\\x24");
    return "'" + s + "'";
}

// Flatten a value onto one line so it cannot escape a "--" comment, and separate adjacent
// dollars so the text cannot close a dollar-quoted procedure body.
function sqlComment(val) {
    if (val === null || val === undefined) return "";
    return String(val).replace(/[\r\n\t]+/g, " ").replace(/\$(?=\$)/g, "$ ");
}

function renderInline(text, ctx, loopVars) {
    if (!text) return "";
    TOKEN_PATTERN.lastIndex = 0;
    // One pass over all token forms. A second pass could reinterpret dollars that came
    // from a rendered value rather than from the template.
    // Test groups by truthiness: paths are never empty, and some ES5 hosts (Jint 2) pass ""
    // rather than undefined for a group that did not take part in the match.
    return text.replace(TOKEN_PATTERN, function (match, literalPath, commentPath, plainPath, condition, whenTrue, whenFalse) {
        if (literalPath) return sqlLiteral(resolvePath(ctx, loopVars, literalPath));
        if (commentPath) return sqlComment(resolvePath(ctx, loopVars, commentPath));
        if (plainPath) return resolvePath(ctx, loopVars, plainPath);
        if (!condition.trim() || !whenTrue) {
            throw new Error('Sisula: expected conditional token ${condition ? "text" : "other text"}$, where a branch is a quoted text or a path (the else branch is optional).');
        }
        var branch = evalConditionInContext(condition, ctx, loopVars) ? whenTrue : whenFalse;
        if (!branch) return "";
        // a literal is its text; a path renders its value as a plain token does, and the value is not read again
        return branch.charAt(0) === '"' ? unquoteString(branch) : resolvePath(ctx, loopVars, branch);
    });
}

function renderContent(text, ctx, loopVars, omitBlank) {
    if (text.indexOf("$/") < 0) return omitBlank && !text.trim() ? "" : renderInline(text, ctx, loopVars);
    var syntax = directiveView(text);
    var directives = new RegExp(INLINE_DIRECTIVE_SOURCE, "gi");
    var output = [], pending = "", end = 0, m;
    while ((m = directives.exec(syntax)) !== null) {
        pending += text.substring(end, m.index);
        if (m[1]) {
            // A completed iteration is output, not more template source.
            output.push(renderInline(pending, ctx, loopVars), renderInlineForeachMatch(m, text, ctx, loopVars));
            pending = "";
        } else {
            var body = text.substr(m.index + m[5].length, m[6].length);
            var parts = splitInlineIfBody(body);
            var branch = evalConditionInContext(parts.condition, ctx, loopVars) ? parts.whenTrue : parts.whenFalse;
            if (branch.indexOf("$/") >= 0) {
                output.push(renderInline(pending, ctx, loopVars), renderContent(branch, ctx, loopVars, false));
                pending = "";
            } else pending += branch;
        }
        end = m.index + m[0].length;
    }
    pending += text.substring(end);
    if (omitBlank && !output.length && !pending.trim()) return "";
    output.push(renderInline(pending, ctx, loopVars));
    return output.join("");
}

function renderInlineForeachMatch(match, text, ctx, loopVars) {
    var varName = match[2];
    var spec = match[3].trim();
    var inlineBody = text.substr(match.index + match[1].length, match[4].length);

    var parsed = parseForeachSpec(spec);
    var items = prepareForeachItems(ctx, loopVars, parsed.path, parsed.whereExpr, parsed.orderPath, parsed.orderDesc, varName);
    if (items.length === 0) return "";

    var sb = [];
    for (var idx = 0; idx < items.length; idx++) {
        var itemObj = items[idx];
        var childVars = loopVars ? cloneLoopVars(loopVars) : {};
        childVars[varName] = itemObj;
        childVars["__LOOP__" + varName] = {
            index: idx,
            count: items.length,
            first: idx === 0,
            last: idx === items.length - 1
        };

        sb.push(renderContent(inlineBody, ctx, childVars, false));
    }
    return sb.join("");
}

function evalConditionOnItem(itemObj, varName, expr, loopVars) {
    if (!expr || !expr.trim()) return true;
    expr = expr.trim();

    var orParts = splitByLogicalOperator(expr, "or");
    if (orParts.length > 1) {
        for (var i = 0; i < orParts.length; i++) {
            if (evalConditionOnItem(itemObj, varName, orParts[i].trim(), loopVars)) return true;
        }
        return false;
    }

    var andParts = splitByLogicalOperator(expr, "and");
    if (andParts.length > 1) {
        for (var i = 0; i < andParts.length; i++) {
            if (!evalConditionOnItem(itemObj, varName, andParts[i].trim(), loopVars)) return false;
        }
        return true;
    }

    var mNotItem = RE_NOT.exec(expr);
    if (mNotItem) return !evalConditionOnItem(itemObj, varName, mNotItem[1].trim(), loopVars);

    var mFunc = RE_FUNC_CALL.exec(expr);
    if (mFunc) {
        var fname = mFunc[1].toLowerCase();
        var argSpan = mFunc[2];
        var args = splitArgs(argSpan);
        if (args.length >= 2) {
            var left = resolveOperand(args[0], itemObj, varName, loopVars);
            var right = resolveOperand(args[1], itemObj, varName, loopVars);
            var ls = String(left != null ? left : "");
            var rs = String(right != null ? right : "");
            if (ls === "" || rs === "") return false;
            switch (fname) {
                case "contains": return ls.toLowerCase().indexOf(rs.toLowerCase()) >= 0;
                case "startswith": return ls.toLowerCase().indexOf(rs.toLowerCase()) === 0;
                case "endswith":
                    var idx = ls.toLowerCase().lastIndexOf(rs.toLowerCase());
                    return idx >= 0 && idx === ls.length - rs.length;
            }
        }
        return false;
    }

    for (var oi = 0; oi < COMPARISON_OPS.length; oi++) {
        var op = COMPARISON_OPS[oi];
        var idx = indexOfOp(expr, op);
        if (idx >= 0) {
            // Use original = as == equivalent
            var usedOp = op === "=" ? "==" : op;
            var left = expr.substring(0, idx).trim();
            var right = expr.substring(idx + op.length).trim();
            var lv = resolveOperand(left, itemObj, varName, loopVars);
            var rv = resolveOperand(right, itemObj, varName, loopVars);
            return compareOperands(lv, rv, usedOp);
        }
    }

    // Only a single path is left at this point. Anything with whitespace outside a literal is an
    // expression this engine does not understand; failing loudly beats silently evaluating false.
    if (/\s/.test(expr) && expr.indexOf('"') < 0) {
        throw new Error('Sisula: cannot parse condition: ' + expr);
    }

    var metaCheck = tryResolveLoopMetadata(loopVars, expr, varName);
    if (metaCheck !== null) return truthy(metaCheck);

    var val = resolveOperandPath(expr, itemObj, varName);
    return truthy(val);
}

function evalConditionInContext(expr, ctx, loopVars) {
    if (!expr || !expr.trim()) return true;
    expr = expr.trim();

    var orParts = splitByLogicalOperator(expr, "or");
    if (orParts.length > 1) {
        for (var i = 0; i < orParts.length; i++) {
            if (evalConditionInContext(orParts[i].trim(), ctx, loopVars)) return true;
        }
        return false;
    }

    var andParts = splitByLogicalOperator(expr, "and");
    if (andParts.length > 1) {
        for (var i = 0; i < andParts.length; i++) {
            if (!evalConditionInContext(andParts[i].trim(), ctx, loopVars)) return false;
        }
        return true;
    }

    var mNotCtx = RE_NOT.exec(expr);
    if (mNotCtx) return !evalConditionInContext(mNotCtx[1].trim(), ctx, loopVars);

    var mFuncCheck = RE_FUNC_CALL.exec(expr);
    if (mFuncCheck) {
        var argSpan = mFuncCheck[2];
        if (loopVars) {
            for (var v in loopVars) {
                if (v.indexOf("__LOOP__") === 0) continue;
                if (argSpan.indexOf(v + ".") >= 0 || argSpan.indexOf(v + ",") >= 0 ||
                    argSpan.indexOf(v + ")") >= 0 || argSpan.indexOf(v) === 0) {
                    return evalConditionOnItem(loopVars[v], v, expr, loopVars);
                }
            }
        }
        return evalConditionOnItem(ctx, "", expr, loopVars);
    }

    var mMethod = RE_METHOD_CALL.exec(expr);
    if (mMethod) {
        var varName2 = mMethod[1];
        var method = mMethod[2].toLowerCase();
        if (loopVars && loopVars["__LOOP__" + varName2]) {
            var meta = loopVars["__LOOP__" + varName2];
            switch (method) {
                case "first": return meta.first === true;
                case "last": return meta.last === true;
                case "index": return meta.index !== 0;
                case "count": return meta.count !== 0;
            }
        }
        return false;
    }

    var mPath = RE_PATH_PROP.exec(expr);
    if (mPath) {
        var varName3 = mPath[1];
        var rest = mPath[2];
        var isLoopVar = loopVars && (loopVars.hasOwnProperty(varName3) || loopVars.hasOwnProperty("__LOOP__" + varName3));
        if (isLoopVar) {
            return evalConditionOnItem(loopVars[varName3], varName3, rest, loopVars);
        }
    }
    return evalConditionOnItem(ctx, "", expr, loopVars);
}

function splitByLogicalOperator(expr, op) {
    if (!expr) return [expr || ""];
    var parts = [];
    var inStr = false;
    var inDbl = false;
    var lastIndex = 0;
    for (var i = 0; i < expr.length; i++) {
        var ch = expr[i];
        if (!inStr && !inDbl && (ch === "'" || ch === '"')) {
            if (ch === "'") inStr = true;
            else inDbl = true;
            continue;
        }
        if (inStr && ch === "'") {
            if (i + 1 < expr.length && expr[i + 1] === "'") {
                i++;
                continue;
            }
            inStr = false;
            continue;
        }
        if (inDbl && ch === '"') {
            if (i + 1 < expr.length && expr[i + 1] === '"') {
                i++;
                continue;
            }
            inDbl = false;
            continue;
        }
        if (!inStr && !inDbl) {
            var atWordBoundary = (i === 0 || !isLetterOrDigit(expr[i - 1]));
            if (atWordBoundary && i + op.length <= expr.length) {
                var candidate = expr.substring(i, i + op.length);
                if (candidate.toLowerCase() === op.toLowerCase()) {
                    var afterWordBoundary = (i + op.length >= expr.length || !isLetterOrDigit(expr[i + op.length]));
                    if (afterWordBoundary) {
                        parts.push(expr.substring(lastIndex, i));
                        lastIndex = i + op.length;
                        i = lastIndex - 1;
                        continue;
                    }
                }
            }
        }
    }
    parts.push(expr.substring(lastIndex));

    if (parts.length === 1 && parts[0] === expr) {
        return [expr];
    }
    return parts;
}

function splitArgs(argList) {
    var parts = [];
    var sb = "";
    var inStr = false;
    var inDbl = false;
    for (var i = 0; i < argList.length; i++) {
        var ch = argList[i];
        if (!inStr && !inDbl && ch === '"') {
            inDbl = true;
            sb += ch;
            continue;
        }
        if (!inStr && !inDbl && ch === "'") {
            inStr = true;
            sb += ch;
            continue;
        }
        if (inDbl && ch === '"') {
            sb += ch;
            if (i + 1 < argList.length && argList[i + 1] === '"') {
                sb += argList[i + 1];
                i++;
                continue;
            }
            inDbl = false;
            continue;
        }
        if (inStr && ch === "'") {
            sb += ch;
            if (i + 1 < argList.length && argList[i + 1] === "'") {
                sb += argList[i + 1];
                i++;
                continue;
            }
            inStr = false;
            continue;
        }
        if (!inStr && !inDbl && ch === ",") {
            parts.push(sb.trim());
            sb = "";
            continue;
        }
        sb += ch;
    }
    if (sb.length > 0 || parts.length > 0) parts.push(sb.trim());
    return parts;
}

function unquoteString(literal) {
    return literal.substring(1, literal.length - 1).replace(/""/g, '"');
}

function resolveOperand(token, itemObj, varName, loopVars) {
    if (!token || !token.trim()) return null;
    token = token.trim();
    if (token.length >= 2) {
        if (token[0] === "'" && token[token.length - 1] === "'") {
            throw new Error("Sisula string literals must use double quotes (\"value\").");
        }
        if (token[0] === '"' && token[token.length - 1] === '"') {
            return unquoteString(token);
        }
    }
    if (token.toLowerCase() === "true") return true;
    if (token.toLowerCase() === "false") return false;
    if (token.toLowerCase() === "null") return null;
    var d = parseFloat(token);
    if (!isNaN(d) && String(d) === token) return d;

    var metaVal = tryResolveLoopMetadata(loopVars, token, varName);
    if (metaVal !== null) {
        return convertLoopMetadataValue(metaVal);
    }

    var s = resolveOperandPath(token, itemObj, varName);
    d = parseFloat(s);
    if (!isNaN(d) && String(d) === s) return d;
    if (s === "true") return true;
    if (s === "false") return false;
    if (s === "null") return null;
    return s;
}

function resolveOperandPath(token, itemObj, varName) {
    if (!token || !varName) {
        return stringifyScalar(resolvePathValue(itemObj, token));
    }
    var inner;
    if (token.indexOf(varName + ".") === 0) inner = token.substring(varName.length + 1);
    else if (token === varName) inner = "";
    else inner = token;
    if (endsWith(inner, "()")) inner = inner.substring(0, inner.length - 2);
    var val = inner === "" ? itemObj : resolvePathValue(itemObj, inner);
    if (val === null || val === undefined) return "";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
}

function compareOperands(lv, rv, op) {
    if (lv === null || lv === undefined || rv === null || rv === undefined) {
        switch (op) {
            case "==": return (lv === null || lv === undefined) && (rv === null || rv === undefined);
            case "!=": return !((lv === null || lv === undefined) && (rv === null || rv === undefined));
            default: return false;
        }
    }

    if (typeof lv === "number" && typeof rv === "number") {
        switch (op) {
            case "==": return lv === rv;
            case "!=": return lv !== rv;
            case ">": return lv > rv;
            case ">=": return lv >= rv;
            case "<": return lv < rv;
            case "<=": return lv <= rv;
            default: return false;
        }
    }

    var ls = String(lv != null ? lv : "");
    var rs = String(rv != null ? rv : "");
    var lowerA = ls.toLowerCase();
    var lowerB = rs.toLowerCase();
    var cmp = lowerA < lowerB ? -1 : (lowerA > lowerB ? 1 : 0);
    switch (op) {
        case "==": return cmp === 0;
        case "!=": return cmp !== 0;
        case ">": return cmp > 0;
        case ">=": return cmp >= 0;
        case "<": return cmp < 0;
        case "<=": return cmp <= 0;
        default: return false;
    }
}

function splitInlineIfBody(body) {
    if (!body) return { condition: "", whenTrue: "", whenFalse: "" };

    var span = body;
    var len = span.length;
    var i = 0;
    while (i < len && isWhitespace(span[i])) i++;
    var start = i;
    var inString = false;
    var quote = "\0";
    var parenDepth = 0;

    while (i < len) {
        var ch = span[i];
        if (inString) {
            if (ch === quote) {
                if (i + 1 < len && span[i + 1] === quote) {
                    i++;
                } else {
                    inString = false;
                }
            }
        } else {
            if (ch === "'" || ch === '"') {
                inString = true;
                quote = ch;
            } else if (ch === "(") {
                parenDepth++;
            } else if (ch === ")") {
                if (parenDepth > 0) parenDepth--;
            } else if (isWhitespace(ch) && parenDepth === 0) {
                var j = i;
                while (j < len && isWhitespace(span[j])) j++;
                if (j >= len) break;

                var prev = i - 1;
                while (prev >= start && isWhitespace(span[prev])) prev--;
                if (prev >= start && isBinaryOperatorChar(span[prev])) {
                    i = j;
                    continue;
                }

                if (startsWithBinaryOperator(span, j) || startsWithLogicalOperator(span, j) || endsWithLogicalOperator(span, i)) {
                    i = j;
                    continue;
                }

                var condition = span.substring(start, i).trim();
                var contentStart = i;
                while (contentStart < len && isWhitespace(span[contentStart])) contentStart++;
                var remainder = span.substring(contentStart);
                var branches = splitInlineIfBranches(remainder);
                return { condition: condition, whenTrue: branches.whenTrue, whenFalse: branches.whenFalse };
            }
        }
        i++;
    }

    var conditionEnd = i;
    while (conditionEnd > start && isWhitespace(span[conditionEnd - 1])) conditionEnd--;
    var condition = span.substring(start, conditionEnd).trim();
    var tail = i < len ? span.substring(i) : "";
    var branches = splitInlineIfBranches(tail);
    return { condition: condition, whenTrue: branches.whenTrue, whenFalse: branches.whenFalse };
}

function splitInlineIfBranches(remainder) {
    if (!remainder) return { whenTrue: remainder || "", whenFalse: "" };
    var syntax = directiveView(remainder);
    var depth = 0;
    var index = 0;
    while (index < remainder.length) {
        var marker = syntax.indexOf("$/", index);
        if (marker < 0) break;
        var keywordStart = marker + 2;
        while (keywordStart < remainder.length && isWhitespace(remainder[keywordStart])) keywordStart++;
        var keywordEnd = keywordStart;
        while (keywordEnd < remainder.length && isLetter(remainder[keywordEnd])) keywordEnd++;
        if (keywordEnd <= keywordStart) {
            index = keywordEnd;
            continue;
        }
        var keyword = remainder.substring(keywordStart, keywordEnd).toLowerCase();
        switch (keyword) {
            case "if":
                depth++;
                break;
            case "endif":
                if (depth > 0) depth--;
                break;
            case "else":
                if (depth === 0) {
                    var whenTrue = remainder.substring(0, marker);
                    var contentStart = keywordEnd;
                    while (contentStart < remainder.length && isWhitespace(remainder[contentStart])) contentStart++;
                    return { whenTrue: whenTrue, whenFalse: remainder.substring(contentStart) };
                }
                break;
            case "elif":
                // "A $/ elif c B $/ else C": the false branch is the inline if "$/ if c B $/ else C $/ endif",
                // which is rendered as any inline directive in a branch is
                if (depth === 0) {
                    return { whenTrue: remainder.substring(0, marker), whenFalse: "$/ if" + remainder.substring(keywordEnd) + "$/ endif" };
                }
                break;
        }
        index = keywordEnd;
    }
    return { whenTrue: remainder, whenFalse: "" };
}

function indexOfOp(expr, op) {
    var inStr = false;
    var inDbl = false;
    for (var i = 0; i <= expr.length - op.length; i++) {
        var ch = expr[i];
        if (!inStr && !inDbl && (ch === "'" || ch === '"')) {
            if (ch === "'") inStr = true;
            else inDbl = true;
        } else if (inStr && ch === "'") {
            inStr = false;
        } else if (inDbl && ch === '"') {
            inDbl = false;
        }
        if (!inStr && !inDbl && expr.substring(i, i + op.length) === op) return i;
    }
    return -1;
}

function truthy(v) {
    var s = (v != null) ? String(v).trim() : "";
    if (s.length === 0) return false;
    if (s.toLowerCase() === "false") return false;
    var num = parseFloat(s);
    if (!isNaN(num) && num === 0 && String(num) === s) return false;
    if (s.toLowerCase() === "null") return false;
    if (s === "[]") return false; // an empty array, as stringified from the bindings
    return true;
}

function tryResolveLoopMetadata(loopVars, token, currentVar) {
    if (!loopVars || !token) return null;
    var meta = resolveLoopMetadataToken(loopVars, token);
    if (meta !== null) return meta;
    if (currentVar && token.indexOf(currentVar + ".") !== 0) {
        meta = resolveLoopMetadataToken(loopVars, currentVar + "." + token);
        if (meta !== null) return meta;
    }
    return null;
}

function resolveLoopMetadataToken(loopVars, path) {
    if (!loopVars || !path) return null;
    var dot = path.indexOf(".");
    if (dot <= 0) return null;
    var varName = path.substring(0, dot);
    var remainder = path.substring(dot + 1);
    if (!remainder) return null;
    if (endsWith(remainder, "()")) remainder = remainder.substring(0, remainder.length - 2);
    if (!isLoopMetadataProperty(remainder)) return null;
    var metaObj = loopVars["__LOOP__" + varName];
    if (metaObj === undefined) return null;
    return String(metaObj[remainder] != null ? metaObj[remainder] : "");
}

function isLoopMetadataProperty(name) {
    return name === "index" || name === "count" || name === "first" || name === "last";
}

function convertLoopMetadataValue(raw) {
    if (raw === null) return null;
    var d = parseFloat(raw);
    if (!isNaN(d) && String(d) === raw) return d;
    if (raw.toLowerCase() === "true") return true;
    if (raw.toLowerCase() === "false") return false;
    if (raw.toLowerCase() === "null") return null;
    return raw;
}

function cloneLoopVars(lv) {
    var result = {};
    for (var k in lv) {
        result[k] = lv[k];
    }
    return result;
}

function parseJSON(str) {
    if (!str || !str.trim()) return {};
    try {
        return JSON.parse(str);
    } catch (e) {
        return {};
    }
}

function startsWith(s, prefix) {
    return s && s.indexOf(prefix) === 0;
}

function endsWith(s, suffix) {
    return s && s.indexOf(suffix, s.length - suffix.length) >= 0;
}

function isBinaryOperatorChar(ch) {
    return ch === "=" || ch === "!" || ch === ">" || ch === "<";
}

function isWhitespace(ch) {
    return ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}

function isLetter(ch) {
    return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
}

function isLetterOrDigit(ch) {
    return isLetter(ch) || (ch >= "0" && ch <= "9");
}

function startsWithBinaryOperator(text, index) {
    if (index >= text.length) return false;
    switch (text[index]) {
        case "=": return true;
        case "!":
            return index + 1 < text.length && text[index + 1] === "=";
        case ">": return true;
        case "<": return true;
        default: return false;
    }
}

function startsWithLogicalOperator(text, index) {
    if (index >= text.length) return false;
    if (index + 3 <= text.length && text.substring(index, index + 3).toLowerCase() === "and") {
        var beforeOk = index === 0 || !isLetterOrDigit(text[index - 1]);
        var afterOk = index + 3 >= text.length || !isLetterOrDigit(text[index + 3]);
        if (beforeOk && afterOk) return true;
    }
    if (index + 2 <= text.length && text.substring(index, index + 2).toLowerCase() === "or") {
        var beforeOk = index === 0 || !isLetterOrDigit(text[index - 1]);
        var afterOk = index + 2 >= text.length || !isLetterOrDigit(text[index + 2]);
        if (beforeOk && afterOk) return true;
    }
    return false;
}

function endsWithLogicalOperator(text, idx) {
    if (idx <= 0 || idx > text.length) return false;
    var end = idx - 1;
    while (end >= 0 && isWhitespace(text[end])) end--;
    if (end < 0) return false;
    var start = end;
    while (start >= 0 && isLetterOrDigit(text[start])) start--;
    start++;
    if (start > end) return false;
    var word = text.substring(start, end + 1);
    var lower = word.toLowerCase();
    return lower === "and" || lower === "or" || lower === "not";
}

function rtrim(s) {
    var end = s.length;
    while (end > 0 && isWhitespace(s[end - 1])) end--;
    return s.substring(0, end);
}

function pathCharacterPattern() {
    // Unicode 17.0; generated by tools/update-path-characters.js.
    return "[0-9A-Z_a-z\u00aa\u00b5\u00ba\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02c1\u02c6" +
        "-\u02d1\u02e0-\u02e4\u02ec\u02ee\u0370-\u0374\u0376\u0377\u037a-\u037d\u037f\u0386\u0388-\u038a\u038c\u038e-\u03a1" +
        "\u03a3-\u03f5\u03f7-\u0481\u048a-\u052f\u0531-\u0556\u0559\u0560-\u0588\u05d0-\u05ea\u05ef-\u05f2\u0620-" +
        "\u064a\u0660-\u0669\u066e\u066f\u0671-\u06d3\u06d5\u06e5\u06e6\u06ee-\u06fc\u06ff\u0710\u0712-\u072f\u074d-\u07a5\u07b1" +
        "\u07c0-\u07ea\u07f4\u07f5\u07fa\u0800-\u0815\u081a\u0824\u0828\u0840-\u0858\u0860-\u086a\u0870-\u0887\u0889-\u088f" +
        "\u08a0-\u08c9\u0904-\u0939\u093d\u0950\u0958-\u0961\u0966-\u096f\u0971-\u0980\u0985-\u098c\u098f\u0990\u0993-" +
        "\u09a8\u09aa-\u09b0\u09b2\u09b6-\u09b9\u09bd\u09ce\u09dc\u09dd\u09df-\u09e1\u09e6-\u09f1\u09fc\u0a05-\u0a0a\u0a0f\u0a10" +
        "\u0a13-\u0a28\u0a2a-\u0a30\u0a32\u0a33\u0a35\u0a36\u0a38\u0a39\u0a59-\u0a5c\u0a5e\u0a66-\u0a6f\u0a72-\u0a74\u0a85-" +
        "\u0a8d\u0a8f-\u0a91\u0a93-\u0aa8\u0aaa-\u0ab0\u0ab2\u0ab3\u0ab5-\u0ab9\u0abd\u0ad0\u0ae0\u0ae1\u0ae6-\u0aef\u0af9\u0b05" +
        "-\u0b0c\u0b0f\u0b10\u0b13-\u0b28\u0b2a-\u0b30\u0b32\u0b33\u0b35-\u0b39\u0b3d\u0b5c\u0b5d\u0b5f-\u0b61\u0b66-\u0b6f" +
        "\u0b71\u0b83\u0b85-\u0b8a\u0b8e-\u0b90\u0b92-\u0b95\u0b99\u0b9a\u0b9c\u0b9e\u0b9f\u0ba3\u0ba4\u0ba8-\u0baa\u0bae-\u0bb9" +
        "\u0bd0\u0be6-\u0bef\u0c05-\u0c0c\u0c0e-\u0c10\u0c12-\u0c28\u0c2a-\u0c39\u0c3d\u0c58-\u0c5a\u0c5c\u0c5d\u0c60\u0c61" +
        "\u0c66-\u0c6f\u0c80\u0c85-\u0c8c\u0c8e-\u0c90\u0c92-\u0ca8\u0caa-\u0cb3\u0cb5-\u0cb9\u0cbd\u0cdc-\u0cde\u0ce0" +
        "\u0ce1\u0ce6-\u0cef\u0cf1\u0cf2\u0d04-\u0d0c\u0d0e-\u0d10\u0d12-\u0d3a\u0d3d\u0d4e\u0d54-\u0d56\u0d5f-\u0d61\u0d66" +
        "-\u0d6f\u0d7a-\u0d7f\u0d85-\u0d96\u0d9a-\u0db1\u0db3-\u0dbb\u0dbd\u0dc0-\u0dc6\u0de6-\u0def\u0e01-\u0e30" +
        "\u0e32\u0e33\u0e40-\u0e46\u0e50-\u0e59\u0e81\u0e82\u0e84\u0e86-\u0e8a\u0e8c-\u0ea3\u0ea5\u0ea7-\u0eb0\u0eb2\u0eb3\u0ebd" +
        "\u0ec0-\u0ec4\u0ec6\u0ed0-\u0ed9\u0edc-\u0edf\u0f00\u0f20-\u0f29\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u1000" +
        "-\u102a\u103f-\u1049\u1050-\u1055\u105a-\u105d\u1061\u1065\u1066\u106e-\u1070\u1075-\u1081\u108e\u1090-\u1099" +
        "\u10a0-\u10c5\u10c7\u10cd\u10d0-\u10fa\u10fc-\u1248\u124a-\u124d\u1250-\u1256\u1258\u125a-\u125d\u1260-\u1288" +
        "\u128a-\u128d\u1290-\u12b0\u12b2-\u12b5\u12b8-\u12be\u12c0\u12c2-\u12c5\u12c8-\u12d6\u12d8-\u1310\u1312-" +
        "\u1315\u1318-\u135a\u1380-\u138f\u13a0-\u13f5\u13f8-\u13fd\u1401-\u166c\u166f-\u167f\u1681-\u169a\u16a0-" +
        "\u16ea\u16f1-\u16f8\u1700-\u1711\u171f-\u1731\u1740-\u1751\u1760-\u176c\u176e-\u1770\u1780-\u17b3\u17d7\u17dc" +
        "\u17e0-\u17e9\u1810-\u1819\u1820-\u1878\u1880-\u1884\u1887-\u18a8\u18aa\u18b0-\u18f5\u1900-\u191e\u1946-" +
        "\u196d\u1970-\u1974\u1980-\u19ab\u19b0-\u19c9\u19d0-\u19d9\u1a00-\u1a16\u1a20-\u1a54\u1a80-\u1a89\u1a90-" +
        "\u1a99\u1aa7\u1b05-\u1b33\u1b45-\u1b4c\u1b50-\u1b59\u1b83-\u1ba0\u1bae-\u1be5\u1c00-\u1c23\u1c40-\u1c49\u1c4d" +
        "-\u1c7d\u1c80-\u1c8a\u1c90-\u1cba\u1cbd-\u1cbf\u1ce9-\u1cec\u1cee-\u1cf3\u1cf5\u1cf6\u1cfa\u1d00-\u1dbf\u1e00" +
        "-\u1f15\u1f18-\u1f1d\u1f20-\u1f45\u1f48-\u1f4d\u1f50-\u1f57\u1f59\u1f5b\u1f5d\u1f5f-\u1f7d\u1f80-\u1fb4\u1fb6" +
        "-\u1fbc\u1fbe\u1fc2-\u1fc4\u1fc6-\u1fcc\u1fd0-\u1fd3\u1fd6-\u1fdb\u1fe0-\u1fec\u1ff2-\u1ff4\u1ff6-\u1ffc" +
        "\u2071\u207f\u2090-\u209c\u2102\u2107\u210a-\u2113\u2115\u2119-\u211d\u2124\u2126\u2128\u212a-\u212d\u212f-\u2139\u213c" +
        "-\u213f\u2145-\u2149\u214e\u2183\u2184\u2c00-\u2ce4\u2ceb-\u2cee\u2cf2\u2cf3\u2d00-\u2d25\u2d27\u2d2d\u2d30-\u2d67" +
        "\u2d6f\u2d80-\u2d96\u2da0-\u2da6\u2da8-\u2dae\u2db0-\u2db6\u2db8-\u2dbe\u2dc0-\u2dc6\u2dc8-\u2dce\u2dd0-" +
        "\u2dd6\u2dd8-\u2dde\u2e2f\u3005\u3006\u3031-\u3035\u303b\u303c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff" +
        "\u3105-\u312f\u3131-\u318e\u31a0-\u31bf\u31f0-\u31ff\u3400-\u4dbf\u4e00-\ua48c\ua4d0-\ua4fd\ua500-\ua60c" +
        "\ua610-\ua62b\ua640-\ua66e\ua67f-\ua69d\ua6a0-\ua6e5\ua717-\ua71f\ua722-\ua788\ua78b-\ua7dc\ua7f1-\ua801" +
        "\ua803-\ua805\ua807-\ua80a\ua80c-\ua822\ua840-\ua873\ua882-\ua8b3\ua8d0-\ua8d9\ua8f2-\ua8f7\ua8fb\ua8fd\ua8fe" +
        "\ua900-\ua925\ua930-\ua946\ua960-\ua97c\ua984-\ua9b2\ua9cf-\ua9d9\ua9e0-\ua9e4\ua9e6-\ua9fe\uaa00-\uaa28" +
        "\uaa40-\uaa42\uaa44-\uaa4b\uaa50-\uaa59\uaa60-\uaa76\uaa7a\uaa7e-\uaaaf\uaab1\uaab5\uaab6\uaab9-\uaabd\uaac0\uaac2" +
        "\uaadb-\uaadd\uaae0-\uaaea\uaaf2-\uaaf4\uab01-\uab06\uab09-\uab0e\uab11-\uab16\uab20-\uab26\uab28-\uab2e" +
        "\uab30-\uab5a\uab5c-\uab69\uab70-\uabe2\uabf0-\uabf9\uac00-\ud7a3\ud7b0-\ud7c6\ud7cb-\ud7fb\uf900-\ufa6d" +
        "\ufa70-\ufad9\ufb00-\ufb06\ufb13-\ufb17\ufb1d\ufb1f-\ufb28\ufb2a-\ufb36\ufb38-\ufb3c\ufb3e\ufb40\ufb41\ufb43\ufb44" +
        "\ufb46-\ufbb1\ufbd3-\ufd3d\ufd50-\ufd8f\ufd92-\ufdc7\ufdf0-\ufdfb\ufe70-\ufe74\ufe76-\ufefc\uff10-\uff19" +
        "\uff21-\uff3a\uff41-\uff5a\uff66-\uffbe\uffc2-\uffc7\uffca-\uffcf\uffd2-\uffd7\uffda-\uffdc]|[" +
        "\ud800][\udc00-\udc0b\udc0d-\udc26\udc28-\udc3a\udc3c\udc3d\udc3f-\udc4d\udc50-\udc5d\udc80-\udcfa\ude80" +
        "-\ude9c\udea0-\uded0\udf00-\udf1f\udf2d-\udf40\udf42-\udf49\udf50-\udf75\udf80-\udf9d\udfa0-\udfc3\udfc8" +
        "-\udfcf]|[\ud801][\udc00-\udc9d\udca0-\udca9\udcb0-\udcd3\udcd8-\udcfb\udd00-\udd27\udd30" +
        "-\udd63\udd70-\udd7a\udd7c-\udd8a\udd8c-\udd92\udd94\udd95\udd97-\udda1\udda3-\uddb1\uddb3-\uddb9\uddbb\uddbc" +
        "\uddc0-\uddf3\ude00-\udf36\udf40-\udf55\udf60-\udf67\udf80-\udf85\udf87-\udfb0\udfb2-\udfba]|[" +
        "\ud802][\udc00-\udc05\udc08\udc0a-\udc35\udc37\udc38\udc3c\udc3f-\udc55\udc60-\udc76\udc80-\udc9e\udce0-" +
        "\udcf2\udcf4\udcf5\udd00-\udd15\udd20-\udd39\udd40-\udd59\udd80-\uddb7\uddbe\uddbf\ude00\ude10-\ude13\ude15-\ude17" +
        "\ude19-\ude35\ude60-\ude7c\ude80-\ude9c\udec0-\udec7\udec9-\udee4\udf00-\udf35\udf40-\udf55\udf60-\udf72" +
        "\udf80-\udf91]|[\ud803][\udc00-\udc48\udc80-\udcb2\udcc0-\udcf2\udd00-\udd23\udd30-\udd39" +
        "\udd40-\udd65\udd6f-\udd85\ude80-\udea9\udeb0\udeb1\udec2-\udec7\udf00-\udf1c\udf27\udf30-\udf45\udf70-\udf81" +
        "\udfb0-\udfc4\udfe0-\udff6]|[\ud804][\udc03-\udc37\udc66-\udc6f\udc71\udc72\udc75\udc83-\udcaf" +
        "\udcd0-\udce8\udcf0-\udcf9\udd03-\udd26\udd36-\udd3f\udd44\udd47\udd50-\udd72\udd76\udd83-\uddb2\uddc1-\uddc4" +
        "\uddd0-\uddda\udddc\ude00-\ude11\ude13-\ude2b\ude3f\ude40\ude80-\ude86\ude88\ude8a-\ude8d\ude8f-\ude9d\ude9f-" +
        "\udea8\udeb0-\udede\udef0-\udef9\udf05-\udf0c\udf0f\udf10\udf13-\udf28\udf2a-\udf30\udf32\udf33\udf35-\udf39\udf3d" +
        "\udf50\udf5d-\udf61\udf80-\udf89\udf8b\udf8e\udf90-\udfb5\udfb7\udfd1\udfd3]|[\ud805][\udc00-\udc34" +
        "\udc47-\udc4a\udc50-\udc59\udc5f-\udc61\udc80-\udcaf\udcc4\udcc5\udcc7\udcd0-\udcd9\udd80-\uddae\uddd8-\udddb" +
        "\ude00-\ude2f\ude44\ude50-\ude59\ude80-\udeaa\udeb8\udec0-\udec9\uded0-\udee3\udf00-\udf1a\udf30-\udf39\udf40" +
        "-\udf46]|[\ud806][\udc00-\udc2b\udca0-\udce9\udcff-\udd06\udd09\udd0c-\udd13\udd15\udd16\udd18" +
        "-\udd2f\udd3f\udd41\udd50-\udd59\udda0-\udda7\uddaa-\uddd0\udde1\udde3\ude00\ude0b-\ude32\ude3a\ude50\ude5c-\ude89" +
        "\ude9d\udeb0-\udef8\udfc0-\udfe0\udff0-\udff9]|[\ud807][\udc00-\udc08\udc0a-\udc2e\udc40\udc50" +
        "-\udc59\udc72-\udc8f\udd00-\udd06\udd08\udd09\udd0b-\udd30\udd46\udd50-\udd59\udd60-\udd65\udd67\udd68\udd6a-" +
        "\udd89\udd98\udda0-\udda9\uddb0-\udddb\udde0-\udde9\udee0-\udef2\udf02\udf04-\udf10\udf12-\udf33\udf50-\udf59" +
        "\udfb0]|[\ud808][\udc00-\udf99]|[\ud809][\udc80-\udd43]|[\ud80b]" +
        "[\udf90-\udff0]|[\ud80c\ud80e\ud80f\ud81c-\ud822\ud840-\ud868\ud86a-\ud86d\ud86f-\ud872\ud874-" +
        "\ud879\ud880-\ud883\ud885-\ud88c][\udc00-\udfff]|[\ud80d][\udc00-\udc2f\udc41-\udc46" +
        "\udc60-\udfff]|[\ud810][\udc00-\udffa]|[\ud811][\udc00-\ude46]|[" +
        "\ud818][\udd00-\udd1d\udd30-\udd39]|[\ud81a][\udc00-\ude38\ude40-\ude5e\ude60-\ude69" +
        "\ude70-\udebe\udec0-\udec9\uded0-\udeed\udf00-\udf2f\udf40-\udf43\udf50-\udf59\udf63-\udf77\udf7d-\udf8f" +
        "]|[\ud81b][\udd40-\udd6c\udd70-\udd79\ude40-\ude7f\udea0-\udeb8\udebb-\uded3\udf00-\udf4a" +
        "\udf50\udf93-\udf9f\udfe0\udfe1\udfe3\udff2\udff3]|[\ud823][\udc00-\udcd5\udcff-\udd1e\udd80-\uddf2" +
        "]|[\ud82b][\udff0-\udff3\udff5-\udffb\udffd\udffe]|[\ud82c][\udc00-\udd22\udd32" +
        "\udd50-\udd52\udd55\udd64-\udd67\udd70-\udefb]|[\ud82f][\udc00-\udc6a\udc70-\udc7c\udc80-" +
        "\udc88\udc90-\udc99]|[\ud833][\udcf0-\udcf9]|[\ud835][\udc00-\udc54\udc56-" +
        "\udc9c\udc9e\udc9f\udca2\udca5\udca6\udca9-\udcac\udcae-\udcb9\udcbb\udcbd-\udcc3\udcc5-\udd05\udd07-\udd0a\udd0d-" +
        "\udd14\udd16-\udd1c\udd1e-\udd39\udd3b-\udd3e\udd40-\udd44\udd46\udd4a-\udd50\udd52-\udea5\udea8-\udec0\udec2" +
        "-\udeda\udedc-\udefa\udefc-\udf14\udf16-\udf34\udf36-\udf4e\udf50-\udf6e\udf70-\udf88\udf8a-\udfa8\udfaa" +
        "-\udfc2\udfc4-\udfcb\udfce-\udfff]|[\ud837][\udf00-\udf1e\udf25-\udf2a]|[\ud838" +
        "][\udc30-\udc6d\udd00-\udd2c\udd37-\udd3d\udd40-\udd49\udd4e\ude90-\udead\udec0-\udeeb\udef0-\udef9" +
        "]|[\ud839][\udcd0-\udceb\udcf0-\udcf9\uddd0-\udded\uddf0-\uddfa\udec0-\udede\udee0-\udee2" +
        "\udee4\udee5\udee7-\udeed\udef0-\udef4\udefe\udeff\udfe0-\udfe6\udfe8-\udfeb\udfed\udfee\udff0-\udffe]|[" +
        "\ud83a][\udc00-\udcc4\udd00-\udd43\udd4b\udd50-\udd59]|[\ud83b][\ude00-\ude03\ude05-" +
        "\ude1f\ude21\ude22\ude24\ude27\ude29-\ude32\ude34-\ude37\ude39\ude3b\ude42\ude47\ude49\ude4b\ude4d-\ude4f\ude51\ude52\ude54\ude57" +
        "\ude59\ude5b\ude5d\ude5f\ude61\ude62\ude64\ude67-\ude6a\ude6c-\ude72\ude74-\ude77\ude79-\ude7c\ude7e\ude80-\ude89\ude8b" +
        "-\ude9b\udea1-\udea3\udea5-\udea9\udeab-\udebb]|[\ud83e][\udff0-\udff9]|[\ud869" +
        "][\udc00-\udedf\udf00-\udfff]|[\ud86e][\udc00-\udc1d\udc20-\udfff]|[\ud873" +
        "][\udc00-\udead\udeb0-\udfff]|[\ud87a][\udc00-\udfe0\udff0-\udfff]|[\ud87b" +
        "][\udc00-\ude5d]|[\ud87e][\udc00-\ude1d]|[\ud884][\udc00-\udf4a\udf50" +
        "-\udfff]|[\ud88d][\udc00-\udc79]";
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = sisulate;
}
if (typeof globalThis !== "undefined") {
    globalThis.sisulate = sisulate;
}

import {language} from "@codemirror/language";
import {isolateHistory} from "@codemirror/commands";

const blocks = new Set(["CompoundStatement", "Block", "ClassBody", "FieldDeclarationList", "DeclarationList"]);
const control = /^(if|for|while|switch|catch)$/;
const operator = /^(AssignOp|Equals|CompareOp|ArithOp|BitOp|LogicOp|UpdateOp|RelationalOp)$/;
const expression = /^(BinaryExpression|AssignmentExpression|AssignStatement|VariableDeclarator|VariableDeclaration|UpdateStatement)$/;
const argumentsOrParams = /^(ArgumentList|ArgList|ParameterList|ParamList|FormalParameters)$/;

function cleanGap(gap, left, right, parent, next) {
  if (!/^[ \t\n]+$/.test(gap)) return;
  // Keep continuation indentation and Python's significant leading whitespace.
  if (gap.includes("\n")) return gap.replace(/[ \t]+\n/g, "\n");
  if (left==="(" || left==="[" || [",",";",")","]"].includes(right) ||
      (left==="{" && right==="}") || argumentsOrParams.test(right) ||
      (right==="[" && /Subscript|Array|Index|Member/.test(parent)) ||
      (next===":" && right==="Body")) return "";
  return " ";
}

export function resetEdit(state, code) {
  if (state.readOnly || state.doc.eq(state.toText(code))) return null;
  return {changes:{from:0, to:state.doc.length, insert:code}, selection:{anchor:0},
    scrollIntoView:true, annotations:isolateHistory.of("full")};
}

export function beautifyEdit(state) {
  const mode = state.facet(language);
  if (!mode || state.readOnly) return null;
  const source = state.doc.toString();
  const tree = mode.parser.parse(source);
  const changes = [];
  // Only edit gaps between parsed siblings. Leave strings, macros and comments intact.
  tree.iterate({enter(ref) {
    if (/String|Comment|Preproc|Macro|RegExp|TemplateString|CharLiteral|JSX/.test(ref.name) || ref.type.isError) return false;
    const parent = ref.node;
    const block = blocks.has(parent.name) && parent.firstChild?.name === "{";
    const top = parent.name === "Program" || (parent.name === "Script" && mode.name === "javascript");
    if (parent.firstChild && (ref.type.isTop || (parent.name==="Body" && parent.to===source.length))) {
      const start=parent.firstChild.from, end=parent.lastChild.to;
      const prefix=source.slice(0,start), suffix=source.slice(end);
      if (top && start && /^\s+$/.test(prefix)) changes.push({from:0,to:start,insert:""});
      if (/^\s+$/.test(suffix)) {
        const insert=suffix.includes("\n") ? "\n" : "";
        if (insert!==suffix) changes.push({from:end,to:source.length,insert});
      }
    }
    // The C++ grammar often includes the semicolon in the statement range
    // without exposing a punctuation node.
    if (parent.lastChild && source[parent.to-1]===";") {
      const from=parent.lastChild.to, to=parent.to-1;
      if (from<to && /^[ \t]+$/.test(source.slice(from,to))) changes.push({from,to,insert:""});
    }
    let depth = 0;
    if (block) {
      for (let p=parent; p; p=p.parent)
        if (blocks.has(p.name) && p.firstChild?.name === "{" && ++depth===100) break;
    }
    for (let left=parent.firstChild; left; ) {
      const right=left.nextSibling;
      if (!right) break;
      const from=left.to, to=right.from, gap=source.slice(from,to);
      const a=left.name, b=right.name;
      let insert;
      if (!left.type.isError && !right.type.isError && left.from<from && right.to>to) {
        if ((block || top) && /^\s*$/.test(gap) && !(a==="{" && b==="}") &&
            !(/Comment/.test(b) && !gap.includes("\n")) && b!==";" && !/Preproc/.test(a+b)) {
          const lines=/\n[ \t]*\n/.test(gap) ? "\n\n" : "\n";
          insert=lines+"    ".repeat(Math.max(0,depth-(b==="}"?1:0)));
        } else if ((block || top) && /^[ \t]*;[ \t]*$/.test(gap) && !/Comment/.test(b)) {
          insert=";\n"+"    ".repeat(Math.max(0,depth-(b==="}"?1:0)));
        } else if (parent.name==="ForStatement" && /^[ \t]*;[ \t]*$/.test(gap) && b!==")") {
          insert="; ";
        } else if ((parent.name==="InitDeclarator" || parent.name==="AssignmentExpression") && /^[ \t]*=[ \t]*$/.test(gap)) {
          insert=" = ";
        } else if (/^[ \t]*$/.test(gap) && (
          a==="," || (parent.name==="ForStatement" && source[from-1]===";" && b!==")") ||
          (parent.name==="FormalParameter" && a==="ArrayType" && b==="Definition") ||
          (a===")" && /Statement$/.test(b)) || (a==="{" && /Comment/.test(b)) ||
          (control.test(a) && source[to]==="(") ||
          (blocks.has(b) && source[to]==="{") || (blocks.has(a) && /^(else|catch|finally|while)$/.test(b)) ||
          (expression.test(parent.name) && (operator.test(a) || operator.test(b)))
        )) insert=" ";
        else insert=cleanGap(gap,a,b,parent.name,source[to]);
      }
      if (insert!==undefined && insert!==gap) changes.push({from,to,insert});
      left=right;
    }
  }});
  if (!changes.length) return null;
  changes.sort((a,b)=>a.from-b.from);
  return {changes, annotations:isolateHistory.of("full")};
}

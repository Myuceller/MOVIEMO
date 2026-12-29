import { IntlMessageFormat } from "intl-messageformat";
import ts from "typescript";

const visibleAttributes = new Set([
  "alt", "title", "placeholder", "aria-label", "aria-description", "accessibilityLabel", "accessibilityHint",
]);

function isUnmarkedKorean(node) {
  if (!ts.isJsxText(node) && !ts.isStringLiteralLike(node)) return false;
  if (!/[가-힣]/.test(node.text)) return false;

  const parent = ts.isJsxExpression(node.parent) ? node.parent.parent : node.parent;
  if (ts.isJsxAttribute(parent)) return visibleAttributes.has(parent.name.text);
  if (ts.isJsxFragment(parent)) return true;
  if (!ts.isJsxElement(parent)) return false;
  // 한국어 전용 분기에서 직접 표시하는 문구는 화면과 스크린 리더의 언어 속성으로 구분한다.
  return !parent.openingElement.attributes.properties.some(attribute =>
    ts.isJsxAttribute(attribute) && ["lang", "accessibilityLanguage"].includes(attribute.name.text) &&
    attribute.initializer?.text === "ko"
  );
}

export function getPlaceholders(message, locale) {
  const format = new IntlMessageFormat(message, locale, undefined, { ignoreTag: true });
  const placeholders = new Set();
  function visit(elements) {
    for (const element of elements) {
      if (element.type !== 0 && "value" in element) placeholders.add(element.value);
      if ("options" in element) {
        for (const option of Object.values(element.options)) visit(option.value);
      }
    }
  }
  visit(format.getAst());
  return [...placeholders].sort();
}

function missingArguments(message, values) {
  if (!message.includes("{")) return [];
  // 외부에서 만든 객체나 전개 구문은 호출 위치에서 전체 속성을 알 수 없다.
  if (values && !ts.isObjectLiteralExpression(values)) return [];
  const properties = values?.properties ?? [];
  if (properties.some(property => ts.isSpreadAssignment(property) || ts.isComputedPropertyName(property.name))) return [];
  const names = new Set(properties.map(property => property.name.text));
  return getPlaceholders(message, "ko").filter(name => !names.has(name));
}

export function inspectSource(file, source) {
  const messages = new Set();
  const problems = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

  function report(node, reason) {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
    problems.push(`${file}:${line + 1} ${reason}`);
  }

  function visit(node) {
    if (isUnmarkedKorean(node)) report(node, `t() 적용 필요 · ${node.text.trim()}`);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      const [firstArgument, values] = node.arguments;
      if ((name === "t" || name === "defineMessage") && firstArgument && ts.isStringLiteralLike(firstArgument)) {
        const message = firstArgument.text;
        messages.add(message);
        if (name === "t") {
          try {
            const missing = missingArguments(message, values);
            if (missing.length) report(node, `전달하지 않은 변수 · ${missing.join(", ")}`);
          } catch (error) {
            report(node, `원문 형식 오류 · ${error.message}`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(tree);
  return { messages, problems };
}

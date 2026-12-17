import { useRef, useState, type ComponentProps } from "react";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { Element, Root } from "hast";
import { all, createLowlight } from "lowlight";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const lowlight = createLowlight(all);
const plainText = "plaintext";
const languageLabels: Record<string, string> = {
  plaintext: "Văn bản",
  bash: "Bash", c: "C", cpp: "C++", csharp: "C#", css: "CSS", dockerfile: "Dockerfile",
  go: "Go", java: "Java", javascript: "JavaScript", json: "JSON", kotlin: "Kotlin",
  markdown: "Markdown", nginx: "NGINX", php: "PHP", powershell: "PowerShell", python: "Python",
  ruby: "Ruby", rust: "Rust", shell: "Shell", sql: "SQL", swift: "Swift", typescript: "TypeScript",
  xml: "HTML / XML", yaml: "YAML",
};
const aliases: Record<string, string> = {
  "c#": "csharp", "c++": "cpp", docker: "dockerfile", html: "xml", js: "javascript", jsx: "javascript",
  ps1: "powershell", py: "python", sh: "bash", text: plainText, ts: "typescript", tsx: "typescript",
  txt: plainText, yml: "yaml",
};
const languages = lowlight.listLanguages();
const languageSet = new Set(languages);
const languageLabel = (language: string) => Object.hasOwn(languageLabels, language)
  ? languageLabels[language] : language.charAt(0).toUpperCase() + language.slice(1);
const commonLanguages = Object.keys(languageLabels).filter(language => language !== plainText && languageSet.has(language))
  .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b)));
const commonSet = new Set([plainText, ...commonLanguages]);
const otherLanguages = languages.filter(language => !commonSet.has(language)).sort((a, b) => languageLabel(a).localeCompare(languageLabel(b)));

function codeLanguage(value: unknown) {
  const language = typeof value === "string" ? value.trim().toLowerCase().split(/\s+/, 1)[0] : "";
  if (!language) return plainText;
  return Object.hasOwn(aliases, language) ? aliases[language] : language;
}

function highlightCode(language: string, code: string) {
  const normalized = codeLanguage(language);
  return lowlight.highlight(lowlight.registered(normalized) ? normalized : plainText, code);
}

function focusLanguageSearch(input: HTMLInputElement | null) {
  if (input) requestAnimationFrame(() => {
    if (input.isConnected) input.focus({ preventScroll: true });
  });
}

function JournalCodeLanguage({ editor, node, updateAttributes }: ReactNodeViewProps) {
  const language = codeLanguage(node.attrs.language);
  const [search, setSearch] = useState("");
  const languageList = useRef<HTMLDivElement>(null);
  const query = search.trim().toLowerCase();
  const choices = [plainText, ...(!languageSet.has(language) ? [language] : []), ...commonLanguages, ...otherLanguages];
  const matches = query ? choices.filter(code => code.includes(query) || languageLabel(code).toLowerCase().includes(query)
    || code === codeLanguage(query)) : choices;

  function chooseLanguage(code: string) {
    if (editor.isEditable) updateAttributes({ language: code === plainText ? null : code });
  }

  return <NodeViewWrapper className="kg-code-block">
    <div className="kg-code-language" contentEditable={false}>
      <DropdownMenu modal={false} onOpenChange={open => { if (open) setSearch(""); }}>
        <DropdownMenuTrigger className="kg-code-language-trigger" aria-label={`Ngôn ngữ khối code: ${languageLabel(language)}`} disabled={!editor.isEditable}>
          {languageLabel(language)} <ChevronDown size={13} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="kg-code-language-menu" align="start" collisionPadding={8}>
          <div className="kg-code-language-search">
            <input ref={focusLanguageSearch} type="search" value={search} aria-label="Tìm ngôn ngữ" placeholder="Tìm ngôn ngữ" onChange={event => setSearch(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Escape") return;
                event.stopPropagation();
                if (event.key === "ArrowDown" || (event.key === "Tab" && !event.shiftKey)) {
                  event.preventDefault();
                  languageList.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus();
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  const first = languageList.current?.querySelector<HTMLElement>('[role="menuitemradio"]');
                  first?.click();
                }
              }} />
          </div>
          <div className="kg-code-language-options" ref={languageList}>
            <DropdownMenuRadioGroup value={language} onValueChange={chooseLanguage}>
              {matches.map(code => <DropdownMenuRadioItem value={code} key={code}>{languageLabel(code)}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
            {!matches.length && <p className="kg-code-language-empty" role="status">Không tìm thấy ngôn ngữ.</p>}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <NodeViewContent<"pre"> as="pre" spellCheck={false} />
  </NodeViewWrapper>;
}

export const JournalCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(JournalCodeLanguage, { contentDOMElementTag: "code" });
  },
}).configure({
  lowlight: {
    ...lowlight,
    registered: (language: string) => lowlight.registered(codeLanguage(language)),
    highlight: highlightCode,
    highlightAuto: (code: string) => highlightCode(plainText, code),
  },
});

function codeElement(pre?: Element) {
  return pre?.children.find((child): child is Element => child.type === "element" && child.tagName === "code");
}

function elementLanguage(code?: Element) {
  const classNames = code?.properties.className;
  const classes = Array.isArray(classNames) ? classNames : typeof classNames === "string" ? classNames.split(/\s+/) : [];
  const languageClass = classes.find(name => typeof name === "string" && name.startsWith("language-"));
  return codeLanguage(typeof languageClass === "string" ? languageClass.slice("language-".length) : undefined);
}

export function highlightJournalCode() {
  return (root: Root) => {
    function visit(parent: Root | Element) {
      for (const child of parent.children) {
        if (child.type !== "element") continue;
        if (child.tagName !== "pre") {
          visit(child);
          continue;
        }
        const code = codeElement(child);
        const language = elementLanguage(code);
        if (code && language !== plainText && lowlight.registered(language) && code.children.every(node => node.type === "text")) {
          const highlighted = highlightCode(language, code.children.map(node => node.value).join(""));
          code.children = highlighted.children.filter(node => node.type === "element" || node.type === "text");
        }
      }
    }
    visit(root);
  };
}

export function JournalCodePreview({ node, ...props }: ComponentProps<"pre"> & { node?: Element }) {
  return <div className="kg-code-block">
    <div className="kg-code-language">{languageLabel(elementLanguage(codeElement(node)))}</div>
    <pre {...props} />
  </div>;
}

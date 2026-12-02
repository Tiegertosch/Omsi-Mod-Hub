import { Fragment } from "react";

import { parseRichText, type RichInline } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

function Inline({ nodes }: { nodes: RichInline[] }) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "text":
        return <Fragment key={index}>{node.text}</Fragment>;
      case "break":
        return <br key={index} />;
      case "strong":
        return (
          <strong key={index} className="font-semibold text-fg">
            <Inline nodes={node.children} />
          </strong>
        );
      case "em":
        return (
          <em key={index}>
            <Inline nodes={node.children} />
          </em>
        );
      case "underline":
        return (
          <u key={index} className="underline-offset-2">
            <Inline nodes={node.children} />
          </u>
        );
    }
  });
}

const HEADINGS = { 2: ["h2", "h3"], 3: ["h3", "h4"], 4: ["h4", "h5"] } as const;

/** Formatierter Nutzertext. Die erste Überschrift richtet sich nach dem umgebenden Abschnitt. */
export function RichText({ text, lang, className, headingLevel = 3 }: {
  text: string; lang?: string; className?: string; headingLevel?: keyof typeof HEADINGS;
}) {
  const [Heading, Subheading] = HEADINGS[headingLevel];
  return (
    <div lang={lang} className={cn("space-y-3 text-[0.95rem] leading-relaxed break-words text-fg/90", className)}>
      {parseRichText(text).map((block, index) => {
        switch (block.type) {
          case "heading":
            return block.level === 2 ? (
              <Heading key={index} className="pt-2 text-lg font-semibold text-fg">
                <Inline nodes={block.content} />
              </Heading>
            ) : (
              <Subheading key={index} className="pt-1 text-base font-semibold text-fg">
                <Inline nodes={block.content} />
              </Subheading>
            );
          case "paragraph":
            return (
              <p key={index}>
                <Inline nodes={block.content} />
              </p>
            );
          case "list": {
            const items = block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="pl-1">
                <Inline nodes={item} />
              </li>
            ));
            return block.ordered ? (
              <ol key={index} start={block.start === 1 ? undefined : block.start} className="list-decimal space-y-1 pl-6">
                {items}
              </ol>
            ) : (
              <ul key={index} className="list-disc space-y-1 pl-6">
                {items}
              </ul>
            );
          }
        }
      })}
    </div>
  );
}

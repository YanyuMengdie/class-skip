import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly';
import rehypeKatex from 'rehype-katex';
import { visit } from 'unist-util-visit';
import type { Root } from 'hast';

// Models sometimes write 0% instead of 0\%. TeX would discard the rest of the line.
function numericPercentages() {
  return (tree: Root) => {
    visit(tree, 'element', node => {
      const classes = node.properties.className;
      if (node.tagName !== 'code' || !Array.isArray(classes) || !classes.includes('language-math')) return;
      for (const child of node.children) {
        if (child.type === 'text') child.value = child.value.replace(/(\d)%/g, '$1\\%');
      }
    });
  };
}

export function PassageReply({ text }: { text: string }) {
  return <ReactMarkdown skipHtml remarkPlugins={[remarkMath, remarkCjkFriendly]}
    rehypePlugins={[numericPercentages, rehypeKatex]}>{text}</ReactMarkdown>;
}

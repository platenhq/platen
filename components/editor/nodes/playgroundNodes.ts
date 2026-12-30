import type { Klass, LexicalNode } from "lexical";

import { CodeHighlightNode, CodeNode } from "@lexical/code";
import { HashtagNode } from "@lexical/hashtag";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { MarkNode } from "@lexical/mark";
import { OverflowNode } from "@lexical/overflow";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import { PageBreakNode } from "./PageBreakNode";
import { CalloutNode } from "./CalloutNode";
import { YouTubeNode } from "./YouTubeNode";
import { TweetNode } from "./TweetNode";
import { ImageNode } from "./ImageNode";
import { FigureCaptionNode, FigureNode } from "./FigureNode";
import "./patchTableCellNode";

const PlaygroundNodes: Array<Klass<LexicalNode>> = [
  HeadingNode,
  ListNode,
  ListItemNode,
  QuoteNode,
  CodeNode,
  TableNode,
  TableCellNode,
  TableRowNode,
  HashtagNode,
  CodeHighlightNode,
  AutoLinkNode,
  LinkNode,
  OverflowNode,
  HorizontalRuleNode,
  PageBreakNode,
  CalloutNode,
  YouTubeNode,
  TweetNode,
  ImageNode,
  FigureNode,
  FigureCaptionNode,
  MarkNode,
];

export default PlaygroundNodes;

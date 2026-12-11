/**
 * 全站检索文档与客户端索引类型（唯一类型真源）
 */
export interface SearchDoc {
  title: string;
  url: string;
  date: string;
  section: string;
  sectionLabel: string;
  tags: string[];
  excerpt: string;
  body: string;
}

export interface IndexedSearchDoc extends SearchDoc {
  titleLower: string;
  tagsLower: string;
  bodyLower: string;
}

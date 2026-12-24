export interface Post {
  id: string;
  name: string;
  username: string;
  text: string;
  createdAt: string;
  createdAtMyt: string;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  views: number;
  engagement: number;
  url: string;
  tags: string[];
}

export interface Feed {
  updatedAt: string;
  windowStart: string;
  windowEnd: string;
  posts: Post[];
}

export type SortKey = "engagement" | "likes" | "reposts" | "replies" | "quotes" | "views";

import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

/**
 * Canonical blog category vocabulary — the single source of truth for the
 * repo side. `category` is validated against this enum, so a post using an
 * unknown category fails the build loudly (instead of silently rendering no
 * badge on the post-detail page, the old `z.string()` failure mode). Every
 * value here MUST have a matching entry in the `CATEGORIES` badge map in
 * `web/src/pages/blog/[...slug].astro`, which is typed `Record<BlogCategory, …>`
 * so TypeScript refuses to compile if the two drift apart.
 */
export const BLOG_CATEGORIES = [
  'updates',
  'how-to',
  'philosophy',
  'security',
  'stories',
  'travel',
  'review',
  'use-case',
  'feature announcement',
  'founder story',
  'memoir',
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

/**
 * Blog collection — reads from the repo-level `content/blog/` directory.
 * This is the original location; keeping it there (vs moving into the Astro
 * project) avoids a needless file move and keeps blog authoring friction low.
 */
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: '../content/blog' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    date: z.coerce.date(),
    category: z.enum(BLOG_CATEGORIES),
    coverEmoji: z.string().optional(),
    coverImage: z.string().optional(),
    excerpt: z.string(),
    subtitle: z.string().optional(),
    /** Optional search title: used for <title> and the social card title when the
     *  headline is an idiom or a joke that nobody searches for. The headline on the
     *  page, the breadcrumb and the BlogPosting headline keep `title`. */
    seoTitle: z.string().min(1).optional(),
    featured: z.boolean().default(false),
    author: z.string().default('greg'),
    /** Optional. Set when a post has been substantively edited after publish.
     *  Byline renders "last updated" and BlogPosting JSON-LD uses it for
     *  `dateModified`. If unset, JSON-LD falls back to the original `date`. */
    updatedDate: z.coerce.date().optional(),
    /** When true, the entry is hidden from production builds (list pages,
     *  sitemap, RSS, direct URL). Visible in `npm run dev:web` so drafts
     *  can be iterated locally. See `isPublished()` in utils/content.ts. */
    draft: z.boolean().default(false),
    /** Optional "the beanie breakdown" summary box at the top of a
     *  feature-style post (see `LongAndShort.astro`). No field, no box.
     *  Golden source: the Notion Blog Posts properties `L&S: What We Built`,
     *  `L&S: How It Helps`, `L&S: Where to Find It`. Text in backticks
     *  renders as an app-path chip. `intro` is an optional one-off line under
     *  the heading, normally omitted (repo-only, like `excerpt`). `.strict()`
     *  so a misspelled key fails the build instead of being dropped. */
    longAndShort: z
      .object({
        built: z.string().trim().min(1),
        helps: z.string().trim().min(1),
        where: z.string().trim().min(1),
        intro: z.string().trim().min(1).optional(),
      })
      .strict()
      .optional(),
  }),
});

/**
 * Guides collection — evergreen pillar pages (reference material).
 *
 * Distinct from blog posts by design:
 * - Undated, authoritative, updated-in-place (not archived)
 * - Lives at /guides/<slug>, NOT in the RSS feed, NOT syndicated to Substack
 * - Aimed at comprehensive topic coverage + long-tail search + AI-citation
 * - Blog posts act as spokes that link into matching pillars
 *
 * Files in content/guides/*.md are picked up automatically.
 */
const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: '../content/guides' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    excerpt: z.string(),
    heroEmoji: z.string().optional(),
    publishedDate: z.coerce.date(),
    lastUpdated: z.coerce.date(),
    /** Blog post slugs that act as spokes for this pillar — rendered in "further reading". */
    relatedPosts: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    /** Optional recap bullets rendered in the "what to take away" card at
     *  the end of the guide. Structured plaintext for AIO skim + citation. */
    keyTakeaways: z.array(z.string()).default([]),
    /** Curriculum scaffolding — these fields make the 4 pillars feel like
     *  one connected walk instead of 4 parallel articles.
     *
     *  `stationSubtitle` renders under the numbered node in the /guides
     *  hero arc. One short sentence describing what THIS chapter does
     *  for the reader.
     *
     *  `prevTeaser` / `nextTeaser` render inside the prev/next cards at
     *  the bottom of each article — a one-sentence tease of the adjacent
     *  chapter so "what's next" is motivated, not just labelled.
     *
     *  `isFinalPillar` swaps the next card for a "payoff" closing card
     *  on the last guide in the sequence.
     *
     *  `loopbackTeaser` renders inside that payoff card as the tease
     *  for re-reading the whole curriculum from chapter 1.
     */
    stationSubtitle: z.string().optional(),
    prevTeaser: z.string().optional(),
    nextTeaser: z.string().optional(),
    isFinalPillar: z.boolean().default(false),
    loopbackTeaser: z.string().optional(),
    /** External references + tools the guide points readers toward.
     *  Renders as a "learn more" aside after the payoff CTA on final
     *  pillars (and could render on non-final pillars too if set).
     *  Kept as structured data so it can be positioned in the
     *  template flow rather than trapped at the end of the markdown
     *  body, where it otherwise collides with the after-content
     *  CTA + related-posts cards. */
    learnMore: z
      .array(
        z.object({
          title: z.string(),
          url: z.url(),
          description: z.string().optional(),
        })
      )
      .default([]),
    /** When true, the entry is hidden from production builds (list pages,
     *  sitemap, direct URL). Visible in `npm run dev:web` so drafts can
     *  be iterated locally. See `isPublished()` in utils/content.ts. */
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog, guides };

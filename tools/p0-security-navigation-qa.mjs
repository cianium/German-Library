import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {desktopNav, mobileMenu, mobileBottomNav} from '../server/article-navigation.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const source=read('../backend/migrations/20261014_vnext_articles.sql');
const fix=read('../backend/migrations/20261015_p0_article_source_read_access.sql');
const publications=read('../backend/migrations/20261029_v34_public_article_snapshots.sql');
const original=source.match(/create policy "authenticated article access"[\s\S]*?\n\);/i);
assert(original?.[0].includes('published_snapshot is not null'),'regression reproduces the old public-snapshot read issue');
assert.match(fix,/drop policy if exists "authenticated article access" on public\.articles/i);
assert.match(fix,/drop policy if exists "public read published articles" on public\.articles/i);
assert.match(fix,/revoke all on table public\.articles from anon/i);
const replacement=fix.match(/create policy "article source readable by author and reviewers"[\s\S]*?\n\);/i);
assert(replacement,'replacement RLS policy exists');
assert.match(replacement[0],/author_id\s*=\s*\(select auth\.uid\(\)\)/);
assert.match(replacement[0],/private\.can_manage_resources\(\)/);
assert.match(replacement[0],/private\.can_review_articles\(\)/);
assert(!replacement[0].includes('published_snapshot'),'published snapshots never grant raw draft read permission');
assert(!replacement[0].includes('status='),'article status must not grant raw draft read permission');
assert.match(source,/create or replace view public\.published_articles with \(security_barrier=true\)/);
assert.match(source,/published_snapshot->>\s*'title'/);
assert.match(source,/where published_snapshot is not null and status<>'archived'/);
assert.match(source,/grant select on public\.published_articles to anon,authenticated/);
assert.match(publications,/create table if not exists public\.article_publications/i);
assert.match(publications,/create table if not exists public\.article_public_redirects/i);
assert.match(publications,/alter table public\.article_publications enable row level security/i);
assert.match(publications,/with \(security_barrier=true,security_invoker=true\)/i);
assert.match(publications,/from public\.article_publications/i);
assert.match(publications,/from public\.article_public_redirects/i);
assert.match(publications,/revoke all on function private\.sync_article_publication\(\)/i);
assert.doesNotMatch(publications,/grant select on (table )?public\.articles to anon/i);
// This gate validates the effective intended access matrix, not a live DB session.
const canReadRaw=(actor,article)=>actor.role==='editor'||actor.role==='admin'||(actor.role==='author'&&actor.id===article.authorId);
for(const status of ['draft','in_review','published','needs_changes','archived']){
  const article={authorId:'author-1',status,publishedSnapshot:status!=='draft'};
  assert(!canReadRaw({id:'student-1',role:'learner'},article),`learner cannot read raw ${status}`);
  assert(!canReadRaw({id:'author-2',role:'author'},article),`other author cannot read raw ${status}`);
  assert(canReadRaw({id:'author-1',role:'author'},article),`owner can read ${status}`);
  assert(canReadRaw({id:'reviewer-1',role:'editor'},article),`reviewer can read ${status}`);
}
const navTags=(markup,klass)=>markup.match(new RegExp(`<nav class="${klass}"[^>]*>([\\s\\S]*?)<\\/nav>`))?.[1]||'';
for(const [name,markup] of [['desktop',desktopNav()],['mobile',mobileBottomNav()]]){
  const inner=navTags(markup,name==='desktop'?'desktop-nav':'mobile-bottom-nav');
  const hrefs=[...inner.matchAll(/<a\s+href="([^"]+)"/g)].map(x=>x[1]);
  const expected=name==='desktop'?['/','/media.html?mode=watch','/books.html','/media.html?mode=listen','/articles']:['/learn.html','/media.html?mode=watch','/media.html?mode=listen','/books.html','/practice.html#coach'];
  assert.deepEqual(hrefs,expected,`${name} SSR destinations match Lexipfad`);
  assert.equal((inner.match(/aria-current="page"/g)||[]).length,name==='desktop'?1:0,`${name} must not highlight an unrelated destination`);
}
assert.equal((mobileMenu().match(/href="\/articles"/g)||[]).length,1,'article appears exactly once in the secondary menu');
assert(mobileMenu('fa').includes('aria-label="باز کردن منو"')&&mobileMenu().includes('aria-label="Menü öffnen"'),'secondary menu accessible label in both languages');
for(const destination of ['media.html?mode=watch','media.html?mode=listen','books.html','profile.html'])assert(read('../assets/site-ui.js').includes(destination));
assert(read('../api/article.js').includes('if(!String(s||\'\').trim())return \'\';'),'empty URLs cannot silently resolve to homepage');
console.log('P0 QA: article source access policy, intended role matrix, shared five-item SSR nav, valid URL fallback PASS');

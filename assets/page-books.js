(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{
  const byId=id=>document.getElementById(id);
  const c=GL.getContent(),search=byId('bookSearch'),level=byId('bookLevel'),type=byId('bookType'),
    list=byId('booksGrid'),all=byId('allBooksGrid'),count=byId('bookCount'),
    featured=byId('featuredBooks'),shelf=byId('booksShelves'),clear=byId('clearBookFilters');
  const types=GL.BOOK_CATEGORIES,books=GL.getBooks(c),fmt=new Intl.NumberFormat(T('fa','de'));
  for(const category of types)type.add(new Option(GL.bookCategoryLabel(category),category));
  const normalize=value=>String(value??'').normalize('NFC').toLocaleLowerCase('fa').replace(/ي/g,'ی').replace(/ك/g,'ک').trim();
  const stringOf=book=>normalize([book.title,book.description,book.provider].join(' '));
  const indexed=books.map(book=>({book,text:stringOf(book)}));
  const query=new URLSearchParams(location.search);
  search.value=(query.get('q')||'').slice(0,120);
  level.value=[...level.options].some(o=>o.value===query.get('level'))?query.get('level'):'';
  type.value=types.includes(query.get('category'))?query.get('category'):'';
  const markup=rows=>rows.map(b=>GL.courseCard(b,c)).join('');
  let browseReady=false;
  function browse(){
    if(browseReady)return;
    const picks=books.filter(b=>b.featured).slice(0,8);
    featured.innerHTML=markup(picks);
    shelf.innerHTML=types.map(t=>({t,rows:books.filter(b=>b.bookType===t)})).filter(x=>x.rows.length).map(s=>
      `<section class="book-shelf"><div class="section-head"><h2 class="section-title" id="book-shelf-${s.t}">${GL.bookCategoryLabel(s.t)}</h2><span class="section-subtitle">${fmt.format(s.rows.length)}${s.rows.length===1?T(" کتاب"," Buch"):T(" کتاب"," Bücher")}</span></div><div class="gl-horizontal-grid" role="region" aria-labelledby="book-shelf-${s.t}" tabindex="0">${markup(s.rows)}</div></section>`
    ).join('');
    all.innerHTML=markup(books);
    browseReady=true;
  }
  function remember(){
    const next=new URL(location.href);
    for(const [key,value] of [['q',search.value.trim()],['level',level.value],['category',type.value]]){
      if(value)next.searchParams.set(key,value);else next.searchParams.delete(key);
    }
    if(next.href!==location.href)history.replaceState(history.state,'',next);
  }
  function render(){
    const q=normalize(search.value),active=Boolean(q||level.value||type.value);
    const rows=active?indexed.filter(({book:b,text})=>
      (!level.value||b.level===level.value)&&(!type.value||b.bookType===type.value)&&(!q||text.includes(q))
    ).map(({book})=>book):books;
    count.textContent=`${fmt.format(rows.length)}${rows.length===1?T(" کتاب"," Buch"):T(" کتاب"," Bücher")}`;
    clear.hidden=!active;
    byId('bookResults').hidden=!active||!rows.length;
    byId('bookEmpty').hidden=rows.length>0;
    byId('bookEmptyHelp').textContent=active?T("عبارت جست‌وجو را عوض کن یا فیلترها را پاک کن.","Versuche einen anderen Suchbegriff oder setze die Filter zurück."):T("فعلاً کتابی در این فهرست موجود نیست.","Hier gibt es noch keine Bücher.");
    byId('allBooksList').hidden=active||!books.length;
    byId('featuredShelf').hidden=active||!books.some(b=>b.featured);
    shelf.hidden=active;
    if(active)list.innerHTML=markup(rows);
    else{list.replaceChildren();browse();}
    GL.hydrateCovers(active?list:document);
  }
  const changed=()=>{remember();render();};
  search.addEventListener('input',changed);
  level.addEventListener('change',changed);
  type.addEventListener('change',changed);
  clear.addEventListener('click',()=>{search.value='';level.value='';type.value='';changed();search.focus();});
  render();
});
})();

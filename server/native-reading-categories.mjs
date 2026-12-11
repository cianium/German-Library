const bookCategories=new Set(['uncategorized','textbook','graded-reader','story','reference']);
export const isNativeReadingCategory=value=>typeof value==='string'&&bookCategories.has(value);

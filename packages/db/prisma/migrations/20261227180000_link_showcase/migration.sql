alter table page_sections drop constraint page_sections_kind_check;
alter table page_sections add constraint page_sections_kind_check check (kind in (
  'header', 'about', 'offers', 'posts', 'courses', 'events', 'faq',
  'link', 'heading', 'text', 'socials', 'embed', 'pictures', 'follow', 'dates', 'countdown', 'code', 'contact', 'form', 'booking',
  'spotlight', 'folder', 'quotes', 'compare'
));

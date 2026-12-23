-- Ein Beleg nennt, was bezahlt wurde, auch wenn Mitglieder die Stufe wechseln oder Creator etwas umbenennen. [F-5]
alter table payments add column item_name text;
update payments p set item_name = t.name
  from subscriptions s join tiers t on t.id = s.tier_id
  where s.id = p.subscription_id;
update payments p set item_name = coalesce(post.title, product.name)
  from order_items i
  left join posts post on post.id = i.post_id
  left join products product on product.id = i.product_id
  where i.order_id = p.order_id;

-- Für jede Art ist höchstens ein Ziel möglich. Fremde Angebote schliessen die
-- zusammengesetzten Schlüssel aus. Keine automatische Gratisaktion.
alter table promo_codes
  add column course_id uuid,
  add column bundle_id uuid,
  add column pass_id uuid,
  add foreign key (creator_id, course_id) references courses (creator_id, id),
  add foreign key (creator_id, bundle_id) references bundles (creator_id, id),
  add foreign key (creator_id, pass_id) references passes (creator_id, id),
  drop constraint promo_codes_applies_to_check,
  add constraint promo_codes_applies_to_check check (applies_to in ('all','tier','product','post','course','bundle','pass')),
  add check (course_id is null or applies_to = 'course'),
  add check (bundle_id is null or applies_to = 'bundle'),
  add check (pass_id is null or applies_to = 'pass'),
  drop constraint promo_codes_percent_off_check,
  add constraint promo_codes_percent_off_check check (
    percent_off between 500 and 9000 or (
      percent_off = 10000 and code is not null and max_redemptions is not null
      and num_nonnulls(post_id, product_id, course_id, bundle_id, pass_id) = 1
    )
  );

-- Die ursprüngliche Summe bleibt durch orders.discount_minor nachvollziehbar.
alter table order_items
  drop constraint order_items_amount_minor_check,
  add constraint order_items_amount_minor_check check (
    amount_minor > 0 or (amount_minor = 0 and price_id is not null and kind in ('post','product','course','bundle','pass'))
  );

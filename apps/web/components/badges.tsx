/** Abzeichen für die Treue (B-5). */
export const Badges = ({ list }: { list: string[] }) =>
  list.length > 0 && (
    <span className="badges">
      {list.map((badge) => (
        <span className="tag" key={badge}>
          {badge}
        </span>
      ))}
    </span>
  );

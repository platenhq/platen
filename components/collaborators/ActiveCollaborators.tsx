import { useOthers } from "@liveblocks/react/suspense";
import Image from "next/image";

const ActiveCollaborators = () => {
  const others = useOthers();
  // Someone with the document open in several tabs is connected once per tab, but shown once
  const collaborators = [...new Map(others.map(({ info }) => [info.id, info])).values()];

  if (!collaborators.length) return null;

  return (
    <ul
      className="hidden items-center justify-end -space-x-2 overflow-visible sm:flex"
      title={`${collaborators.length} active collaborator${collaborators.length > 1 ? "s" : ""}`}
    >
      {collaborators.map(({ id, avatar, name, color }) => (
        <li
          key={id}
          className="relative list-none transition-transform duration-200 hover:z-10 hover:scale-110"
        >
          <Image
            src={avatar}
            alt={name}
            title={name}
            width={32}
            height={32}
            className="ring-surface size-7.5 rounded-full shadow-xs ring-2"
            style={{ border: `2px solid ${color || "var(--primary)"}` }}
          />
        </li>
      ))}
    </ul>
  );
};

export default ActiveCollaborators;

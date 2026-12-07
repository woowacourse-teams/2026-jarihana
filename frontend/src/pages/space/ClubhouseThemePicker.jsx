import { useState } from "react";
import { Check, House } from "lucide-react";
import "./clubhouse-setup.css";

export function ThemeCatalogStatus({ catalog }) {
  if (catalog.isError) return <div role="alert">아지트 테마를 불러오지 못했어요.{" "}
    <button type="button" data-ph-capture-attribute-action="space_template_retry" onClick={() => catalog.refetch()}>다시 시도</button>
  </div>;
  if (!catalog.data) return <p role="status">아지트 테마를 불러오는 중이에요.</p>;
  if (!catalog.data.length) return <p role="status">선택할 수 있는 아지트가 아직 없어요.</p>;
  return null;
}

export function ThemePreview({ imageUrl }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return imageUrl && imageUrl !== failedUrl
    ? <img alt="" src={imageUrl} width={384} height={351} onError={() => setFailedUrl(imageUrl)} />
    : <span className="clubhouse-setup__placeholder"><House aria-hidden="true" size={32} /></span>;
}

export function ClubhouseThemePicker({ catalog, disabled, onSelect, selected }) {
  if (catalog.isError || !catalog.data?.length) return <ThemeCatalogStatus catalog={catalog} />;
  return (
    <div aria-label="아지트 테마" className="clubhouse-setup__cards" role="group">
      {catalog.data.map(({ id, name, imageUrl }) => (
        <button
          aria-pressed={selected === id}
          className="clubhouse-setup__card"
          data-ph-capture-attribute-action="space_template_select"
          disabled={disabled}
          key={id}
          onClick={() => onSelect(id)}
          type="button"
        >
          <ThemePreview imageUrl={imageUrl} />
          <span>{name}</span>
          {selected === id && <Check aria-hidden="true" className="clubhouse-setup__check" size={22} />}
        </button>
      ))}
    </div>
  );
}

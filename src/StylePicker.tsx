import { useId, useState } from "react";
import { Check, ChevronRight, Palette } from "lucide-react";
import { Modal } from "./components";
import { drawingStyles, type DrawingStyle } from "./providers";

// Una misma pera en seis técnicas para poder comparar los trazos.
function StyleSample({ style }: { style: DrawingStyle }) {
  const id = useId();
  const outline =
    "M53 22C40 22 42 36 29 49C12 66 27 89 49 85C72 92 88 71 75 52C64 37 67 22 53 22Z";
  const stem = "M52 24Q52 16 59 8M54 19Q45 3 33 11Q43 23 54 19";
  const shade = "M62 36Q78 77 32 79Q69 97 78 68Q78 54 62 36";
  const [pencil, charcoal, ink, technical, light, water] = drawingStyles;
  const dark = style === charcoal;
  const fine = style === technical;
  const color = style === water ? "#64828b" : fine ? "#385a81" : "#343646";
  return (
    <svg
      viewBox="0 0 106 94"
      aria-hidden="true"
      fill="none"
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <pattern
          id={id}
          patternUnits="userSpaceOnUse"
          width={dark ? 2 : 4}
          height={dark ? 2 : 4}
          patternTransform="rotate(32)"
        >
          {style === ink ? (
            <circle r="0.9" cx="2" cy="2" fill={color} stroke="none" />
          ) : (
            <path d="M0 0V5" strokeWidth={dark ? 3 : 1.4} />
          )}
        </pattern>
      </defs>
      {fine && (
        <path
          d="M52 4V92M14 22H89M14 86H89M22 28V91M79 28V91M14 66H89M15 88L64 6M89 87L45 4"
          opacity=".42"
          strokeWidth=".7"
        />
      )}
      {style === water && (
        <g fill="#6495a3" stroke="none">
          <path d={outline} opacity=".2" />
          <path
            d="M42 25Q65 15 67 45T78 68Q79 92 39 85Q25 84 20 64Q42 85 51 59T42 25"
            opacity=".34"
          />
          <path d={shade} opacity=".38" />
        </g>
      )}
      {style !== light && style !== water && (
        <path d={shade} fill={`url(#${id})`} stroke="none" />
      )}
      {dark && <path d="M63 37Q100 98 33 79" opacity=".6" strokeWidth="7" />}
      {style === ink && (
        <path
          d="M66 39Q97 92 35 82Q73 93 79 66L75 52Z"
          fill={color}
          strokeWidth="2"
        />
      )}
      <g
        opacity={style === light ? 0.58 : 1}
        strokeWidth={dark ? 2.8 : style === ink ? 2.2 : fine ? 0.95 : 1.25}
      >
        <path d={outline} />
        <path d={stem} />
        <path d="M48 22Q52 26 57 23M37 50Q29 57 30 63" />
      </g>
      {(style === light || dark || style === pencil) && (
        <g opacity={dark ? 0.7 : 0.36} strokeWidth={dark ? 1.8 : 0.9}>
          <path d={outline} transform="translate(-1 1) rotate(3 52 50)" />
          <path d="M15 73Q25 46 36 42L47 20M24 79Q56 92 80 75M68 43Q83 58 76 74M30 84L82 81M38 31Q56 9 65 34" />
        </g>
      )}
    </svg>
  );
}

export function StylePicker({
  style,
  choose,
}: {
  style: DrawingStyle;
  choose: (value: DrawingStyle) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="style-choice" onClick={() => setOpen(true)}>
        <Palette /> Estilo de dibujo <strong>{style.name}</strong>{" "}
        <ChevronRight />
      </button>
      {open && (
        <Modal title="Elige un estilo" close={() => setOpen(false)}>
          <div className="style-grid">
            {drawingStyles.map((item) => (
              <button
                key={item.name}
                aria-label={item.name}
                aria-pressed={style === item}
                onClick={() => {
                  choose(item);
                  setOpen(false);
                }}
              >
                <StyleSample style={item} />
                {style === item && <Check />}
                <strong>{item.name}</strong>
                <small>{item.hint}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

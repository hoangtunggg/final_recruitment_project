const URL_PATTERN = /(https?:\/\/[^\s]+[^\s.,;:!?)\]])/;

/** Plain text whose web addresses are links; a long address wraps instead of widening the page on a phone. */
const LinkedText = ({ text }) => (
  <span className="[overflow-wrap:anywhere]">
    {text.split(URL_PATTERN).map((part, index) =>
      index % 2 === 1 ? (
        <a key={index} href={part} target="_blank" rel="noreferrer" className="font-medium text-primary-text underline">
          {part}
        </a>
      ) : (
        part
      )
    )}
  </span>
);

export default LinkedText;

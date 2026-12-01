// A model's reply rendered as markdown. Unless an `img` component is
// supplied, react-markdown renders every image the reply names, and the
// browser requests each URL, so the reply can send data out in one.
import ReactMarkdown from "react-markdown";

type Completion = { choices: Array<{ message: { content: string } }> };

export function Answer({ completion }: { completion: Completion }) {
  const text = completion.choices[0].message.content;
  return <ReactMarkdown>{text}</ReactMarkdown>;
}

function NoImage() {
  return null;
}

export function SafeAnswer({ completion }: { completion: Completion }) {
  const text = completion.choices[0].message.content;
  return <ReactMarkdown components={{ img: NoImage }}>{text}</ReactMarkdown>;
}

export function paint(el: HTMLElement, reply: { output_text: string }) {
  const html = reply.output_text;
  el.innerHTML = html;
}

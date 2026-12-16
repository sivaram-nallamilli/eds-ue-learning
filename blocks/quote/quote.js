import { moveInstrumentation } from '../../scripts/scripts.js';

export default function decorate(block) {
  const [quoteRow, authorRow, roleRow] = [...block.children];

  const blockquote = document.createElement('blockquote');
  blockquote.className = 'quote-text';
  if (quoteRow) {
    moveInstrumentation(quoteRow, blockquote);
    blockquote.append(...(quoteRow.firstElementChild?.childNodes || []));
  }

  const figure = document.createElement('figure');
  figure.append(blockquote);

  const author = authorRow?.textContent.trim();
  const role = roleRow?.textContent.trim();
  if (author || role) {
    const caption = document.createElement('figcaption');
    if (author) {
      const name = document.createElement('span');
      name.className = 'quote-author';
      moveInstrumentation(authorRow.querySelector('[data-aue-prop]') || authorRow, name);
      name.textContent = author;
      caption.append(name);
    }
    if (role) {
      const roleEl = document.createElement('span');
      roleEl.className = 'quote-role';
      moveInstrumentation(roleRow.querySelector('[data-aue-prop]') || roleRow, roleEl);
      roleEl.textContent = role;
      caption.append(roleEl);
    }
    figure.append(caption);
  }

  block.replaceChildren(figure);
}

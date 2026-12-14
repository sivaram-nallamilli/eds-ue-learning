import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

export default function decorate(block) {
  /* change to ul, li */
  const ul = document.createElement('ul');
  [...block.children].forEach((row) => {
    const li = document.createElement('li');
    moveInstrumentation(row, li);
    while (row.firstElementChild) li.append(row.firstElementChild);
    /* optional link cell: a cell whose only content is a link wraps the whole card */
    const linkCell = [...li.children].find((div) => {
      const a = div.querySelector('a');
      return a && a.textContent.trim() === div.textContent.trim();
    });
    let href;
    if (linkCell) {
      href = linkCell.querySelector('a').href;
      linkCell.remove();
    }
    [...li.children].forEach((div) => {
      if (div.children.length === 1 && div.querySelector('picture')) div.className = 'cards-card-image';
      else div.className = 'cards-card-body';
    });
    if (href) {
      const a = document.createElement('a');
      a.className = 'cards-card-link';
      a.href = href;
      a.append(...li.children);
      li.append(a);
    }
    ul.append(li);
  });
  ul.querySelectorAll('picture > img').forEach((img) => {
    const optimizedPic = createOptimizedPicture(img.src, img.alt, false, [{ width: '750' }]);
    moveInstrumentation(img, optimizedPic.querySelector('img'));
    img.closest('picture').replaceWith(optimizedPic);
  });
  block.replaceChildren(ul);
}

const TYPES = ['info', 'success', 'warning'];

/**
 * Decorates the callout block. The type is a block class (info is the default).
 * A first paragraph that only contains bold text is styled as the title.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  if (!TYPES.some((type) => block.classList.contains(type))) {
    block.classList.add('info');
  }
  block.setAttribute('role', 'note');

  const first = block.querySelector('p');
  if (first && first.children.length === 1 && first.firstElementChild.tagName === 'STRONG'
    && first.textContent.trim() === first.firstElementChild.textContent.trim()) {
    first.classList.add('callout-title');
  }
}

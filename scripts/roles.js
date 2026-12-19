{
  const mark = document.querySelector('.role-line mark');
  const roles = [
    { text: mark.textContent, highlight: 'yellow', marker: 'coral' },
    { text: 'product-centered thinker', highlight: 'mint', marker: 'sky' },
    { text: 'tech-enabled designer', highlight: 'pink', marker: 'orange' },
    { text: 'human-centered developer', highlight: 'sky', marker: 'pink' },
  ];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer;
  let index = 0;

  function type(length) {
    const role = roles[index].text;
    mark.textContent = role.slice(0, length);
    if (length < role.length) {
      timer = setTimeout(() => type(length + 1), 70);
    } else {
      timer = setTimeout(select, 900);
    }
  }

  function select() {
    const { highlight, marker } = roles[index];
    mark.style.setProperty('--highlight', `var(--${highlight})`);
    mark.style.setProperty('--marker', `var(--${marker})`);
    mark.classList.replace('typing', 'selected');
    timer = setTimeout(replace, 1100);
  }

  function replace() {
    index = (index + 1) % roles.length;
    mark.classList.replace('selected', 'typing');
    type(1);
  }

  function resetRoles() {
    clearTimeout(timer);
    index = 0;
    mark.textContent = roles[0].text;
    mark.style.removeProperty('--highlight');
    mark.style.removeProperty('--marker');
    mark.classList.remove('typing', 'selected');
    if (!motion.matches) {
      mark.classList.add('selected');
      timer = setTimeout(replace, 2200);
    }
  }

  motion.addEventListener('change', resetRoles);
  resetRoles();
}

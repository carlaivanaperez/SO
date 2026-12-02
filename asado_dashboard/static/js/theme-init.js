/* Aplica tema y estado del menú antes del primer pintado (evita parpadeo). */
(function () {
  try {
    var t = localStorage.getItem("asado-theme");
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    if (localStorage.getItem("asado-sidebar") === "collapsed") document.documentElement.classList.add("pre-collapsed");
  } catch (e) { /* almacenamiento no disponible: se usa el tema del sistema */ }
})();

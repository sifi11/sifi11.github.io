const year = document.querySelector("#year");

if (year) {
	year.textContent = new Date().getFullYear();
}

// Bayer-ordered reveals: every <dt-reveal> develops its content in the dither
// matrix's sequence as it scrolls into view, with siblings staggering in one
// after another. The Dither elements handle reduced motion and dither=0
// themselves; here we only decide when to play.
const reveals = [...document.querySelectorAll("dt-reveal")];

if (!("IntersectionObserver" in window)) {
	// Content is visible by default; nothing to orchestrate.
} else if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
	// Show everything immediately, no development animation.
} else {
	// Pre-hide anything still below the fold so it can't flash before it
	// develops; play() manages opacity from there.
	for (const el of reveals) {
		if (el.getBoundingClientRect().top > window.innerHeight) {
			el.style.opacity = "0";
		}
	}

	const groups = new Map();
	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				const el = entry.target;
				observer.unobserve(el);
				// Siblings inside the same section develop one after another.
				const section = el.closest("section");
				const index = groups.get(section) ?? 0;
				groups.set(section, index + 1);
				setTimeout(() => el.play(), Math.min(index * 110, 440));
			});
		},
		{ threshold: 0.2, rootMargin: "0px 0px -40px 0px" }
	);

	reveals.forEach((el) => observer.observe(el));
}

// The hero record re-develops when you click it (develop() no-ops to a flat
// draw under reduced motion, so this is safe for everyone).
const disc = document.querySelector("#hero-disc");
if (disc) {
	disc.addEventListener("click", () => disc.develop());
}

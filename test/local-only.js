/*
 * The test page ships in the repo, so GitHub Pages would serve it too.
 * The harness has a looser content security policy than the game. Run it
 * only from this computer. The files stay in the repo for the local suite.
 */
const host = location.hostname;
const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';

if (!local) {
    document.title = 'Tests';
    document.body.replaceChildren();
    const note = document.createElement('p');
    note.textContent = 'These tests run on this computer only.';
    document.body.appendChild(note);
} else {
    await import('./tests.js');
}

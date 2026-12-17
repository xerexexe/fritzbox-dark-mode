import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../fritzbox-dark.user.js', import.meta.url), 'utf8');
const split = '})(function installDarkMode() {';
assert.ok(source.includes(split));
const gate = source.split(split)[0] + '})(function installDarkMode() { calls += 1; });';
const include = source.match(/^\/\/ @include\s+\/(.+)\/$/m);
assert.ok(include, 'private IPv4 include pattern present');
const pattern = new RegExp(include[1]);

for (const url of [
    'https://192.168.50.42/cgi-bin/firmwarecfg',
    'http://192.168.178.1/',
    'http://10.0.0.1:8080/',
    'https://172.16.0.1/',
    'https://172.31.255.254/',
]) assert.equal(pattern.test(url), true, url);

for (const url of [
    'https://192.168.50.42.example.org/',
    'https://172.15.0.1/',
    'http://172.32.0.1/',
    'https://1.1.1.1/',
    'http://localhost/',
    'https://example.org/192.168.50.42/',
]) assert.equal(pattern.test(url), false, url);

function setup({hostname, title = '', readyState = 'loading', parentTitle, crossOrigin = false}) {
    let observing = false;
    let observerCallback;
    const listeners = new Map();
    const document = {
        title, readyState,
        addEventListener(name, callback) { listeners.set(name, callback); },
        removeEventListener(name, callback) {
            if (listeners.get(name) === callback) listeners.delete(name);
        },
    };
    const location = {hostname, origin: 'https://' + hostname};
    const window = {};
    window.parent = parentTitle === undefined ? window : {
        location: {origin: crossOrigin ? 'https://other.invalid' : location.origin},
        document: {title: parentTitle},
    };
    class MutationObserver {
        constructor(callback) { observerCallback = callback; }
        observe() { observing = true; }
        disconnect() { observing = false; }
    }
    const environment = {document, location, window, MutationObserver, calls: 0};
    vm.runInNewContext(gate, environment);
    return {
        get calls() { return environment.calls; },
        get observing() { return observing; },
        title(value) { document.title = value; if (observing) observerCallback(); },
        finish() { document.readyState = 'interactive'; listeners.get('DOMContentLoaded')?.(); },
    };
}

for (const hostname of ['fritz.box', 'mesh.fritz.box', 'fritz.repeater', 'labor.fritz.repeater']) {
    const page = setup({hostname});
    assert.equal(page.calls, 1, hostname);
    assert.equal(page.observing, false, hostname);
}
for (const title of ['FRITZ!Repeater', 'FRITZ!Repeater 1200 AX', 'FRITZ!Box 7590 AX', 'FRITZ!Box 5690 Pro']) {
    const page = setup({hostname:'192.168.50.42', title});
    assert.equal(page.calls, 1, title);
}
const delayed = setup({hostname:'192.168.50.42'});
assert.equal(delayed.calls, 0);
assert.equal(delayed.observing, true);
delayed.title('FRITZ!Repeater');
assert.equal(delayed.calls, 1);
assert.equal(delayed.observing, false);
delayed.finish();
assert.equal(delayed.calls, 1);

for (const title of ['Home Assistant', 'Synology DSM', 'FRITZ!Box Anleitung', 'FRITZ!Repeater kaufen', 'Login']) {
    const page = setup({hostname:'192.168.50.42', title});
    page.finish();
    assert.equal(page.calls, 0, title);
    assert.equal(page.observing, false, title);
}

for (const hostname of ['fakefritz.box', 'fritz.repeater.example.org']) {
    const page = setup({hostname, title:'Other device'});
    page.finish();
    assert.equal(page.calls, 0, hostname);
}
const embedded = setup({hostname:'192.168.50.42', parentTitle:'FRITZ!Repeater'});
assert.equal(embedded.calls, 1);
const foreign = setup({hostname:'192.168.50.42', parentTitle:'FRITZ!Repeater', crossOrigin:true});
foreign.finish();
assert.equal(foreign.calls, 0);
const alreadyLoaded = setup({hostname:'192.168.50.42', title:'Home Assistant', readyState:'complete'});
assert.equal(alreadyLoaded.calls, 0);
assert.equal(alreadyLoaded.observing, false);
console.log('PASS: 11 URL cases, 19 activation scenarios, early canonical host activation, late title, negative devices, embedded frames and cleanup.');


# Regression tests

Use Node.js 22.13+ (or a newer supported release):

```sh
cd tests
npm install --ignore-scripts
npm test
```

Tests execute the userscripts in isolated Node/DOM environments. They cover FF14 text replacement, Grok request rewriting, waterfall image ownership and Like fallback, and screenshot theme inputs. They do not prove compatibility with live X/Bilibili APIs, Safari Userscripts, Tampermonkey execution worlds, or final html2canvas pixel output.

The Advanced and Classic waterfall scripts are alternatives; install only one.

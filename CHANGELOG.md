# Changelog

## [3.12.7](https://github.com/zackwag/caddy-ui/compare/v3.12.6...v3.12.7) (2027-01-01)


### Bug Fixes

* **tls:** mark expired internal certificates as expired ([#706](https://github.com/zackwag/caddy-ui/issues/706)) ([ee645e9](https://github.com/zackwag/caddy-ui/commit/ee645e9fb0936a438e6fc56eab2c9e718ae5c1ea))
* **tls:** show hours left on short-lived certificates ([#705](https://github.com/zackwag/caddy-ui/issues/705)) ([e0f1dff](https://github.com/zackwag/caddy-ui/commit/e0f1dff4abf307d39b2dfd22ee59927d8ebe58d1))

## [3.12.6](https://github.com/zackwag/caddy-ui/compare/v3.12.5...v3.12.6) (2027-01-01)


### Features

* **tls:** show certificate details and filter by issuer ([#702](https://github.com/zackwag/caddy-ui/issues/702)) ([acf803d](https://github.com/zackwag/caddy-ui/commit/acf803dd577e208df2f7043a15974dc00961606f))


### Miscellaneous Chores

* release as 3.12.6 ([864eb21](https://github.com/zackwag/caddy-ui/commit/864eb21702e3093089152f053660381f965b552a))

## [3.12.5](https://github.com/zackwag/caddy-ui/compare/v3.12.4...v3.12.5) (2027-01-01)


### Bug Fixes

* **tls:** mark replaced ACME certificates as superseded ([#697](https://github.com/zackwag/caddy-ui/issues/697)) ([3e376ce](https://github.com/zackwag/caddy-ui/commit/3e376ce50d97339c0a82c90886705668b76b9100))

## [3.12.4](https://github.com/zackwag/caddy-ui/compare/v3.12.3...v3.12.4) (2026-12-30)


### Miscellaneous Chores

* **deps:** bump @fontsource-variable/noto-sans-arabic from 5.3.1 to 6.0.0 in /src/frontend ([#690](https://github.com/zackwag/caddy-ui/issues/690)) ([23c94aa](https://github.com/zackwag/caddy-ui/commit/23c94aa035bca2d6b5580cfa38affce6bb4e2d9d))
* **deps:** bump @fontsource/ibm-plex-mono from 5.3.2 to 6.0.0 in /src/frontend ([#691](https://github.com/zackwag/caddy-ui/issues/691)) ([dd2a8f0](https://github.com/zackwag/caddy-ui/commit/dd2a8f0bf94943d9c6d6c157d69bb42c9d68552a))
* **deps:** bump @fontsource/ibm-plex-sans from 5.3.1 to 6.0.0 in /src/frontend ([#692](https://github.com/zackwag/caddy-ui/issues/692)) ([bcface5](https://github.com/zackwag/caddy-ui/commit/bcface52cacfd33a0b57bab4e0d4e0360b87ed86))
* **deps:** bump the production group in /src/frontend with 3 updates ([#687](https://github.com/zackwag/caddy-ui/issues/687)) ([3f6618f](https://github.com/zackwag/caddy-ui/commit/3f6618f8dc161fab900adebf7e67513edd2f5dc7))

## [3.12.3](https://github.com/zackwag/caddy-ui/compare/v3.12.2...v3.12.3) (2026-12-23)


### Miscellaneous Chores

* **deps:** bump @simplewebauthn/server from 14.2.0 to 14.2.1 in /src/backend in the production group ([#674](https://github.com/zackwag/caddy-ui/issues/674)) ([a8b1502](https://github.com/zackwag/caddy-ui/commit/a8b150219c430c77fdc454e9335d685bc3c1da34))
* **deps:** bump the production group in /src/frontend with 3 updates ([#675](https://github.com/zackwag/caddy-ui/issues/675)) ([c2dd218](https://github.com/zackwag/caddy-ui/commit/c2dd21841611bed74003a29edeaa4a4fb45fc02b))

## [3.12.2](https://github.com/zackwag/caddy-ui/compare/v3.12.1...v3.12.2) (2026-12-22)


### Bug Fixes

* correct remote instance proxying and give shared logic one owner ([#670](https://github.com/zackwag/caddy-ui/issues/670)) ([a5f6a1f](https://github.com/zackwag/caddy-ui/commit/a5f6a1f00de4f88a79914838214d9c3821a70e7d))

## [3.12.1](https://github.com/zackwag/caddy-ui/compare/v3.12.0...v3.12.1) (2026-12-22)


### Bug Fixes

* **federation:** end a central's open streams when its session ends ([#668](https://github.com/zackwag/caddy-ui/issues/668)) ([fa09cdb](https://github.com/zackwag/caddy-ui/commit/fa09cdbfb50a9e9bfc80f8c5dad928775735379a))

## [3.12.0](https://github.com/zackwag/caddy-ui/compare/v3.11.6...v3.12.0) (2026-12-22)


### Features

* federation — manage Caddy instances across multiple hosts ([#664](https://github.com/zackwag/caddy-ui/issues/664)) ([7d96c9a](https://github.com/zackwag/caddy-ui/commit/7d96c9ab718447b5cd6af185f73281982383e2ea))
* **logs:** read container output as a log source ([#662](https://github.com/zackwag/caddy-ui/issues/662)) ([9b273b9](https://github.com/zackwag/caddy-ui/commit/9b273b94b682868e8e5405eae5c560a93a2238b7))

## [3.11.6](https://github.com/zackwag/caddy-ui/compare/v3.11.5...v3.11.6) (2026-12-16)


### Miscellaneous Chores

* **deps:** bump the production group across 1 directory with 3 updates ([#658](https://github.com/zackwag/caddy-ui/issues/658)) ([db2d5f9](https://github.com/zackwag/caddy-ui/commit/db2d5f95a0d4d066aceb82a0a285d0f2f7f90f02))
* **deps:** bump the production group in /src/backend with 2 updates ([#656](https://github.com/zackwag/caddy-ui/issues/656)) ([a43e50d](https://github.com/zackwag/caddy-ui/commit/a43e50d33166ff1b07413567884b3bd3d1f6e2c6))

## [3.11.5](https://github.com/zackwag/caddy-ui/compare/v3.11.4...v3.11.5) (2026-12-10)


### Features

* **editor:** suggest environment variables in the Caddyfile editor ([#651](https://github.com/zackwag/caddy-ui/issues/651)) ([2299d93](https://github.com/zackwag/caddy-ui/commit/2299d93e69c87298c824951140add3ad914f3f3c))
* **instances:** suggest variables from an optional instance env file ([#652](https://github.com/zackwag/caddy-ui/issues/652)) ([1f9f661](https://github.com/zackwag/caddy-ui/commit/1f9f6613db2c0ff8afe19cb3d6bdf5c9e7f50f77))


### Miscellaneous Chores

* release as 3.11.5 ([#655](https://github.com/zackwag/caddy-ui/issues/655)) ([c80b5a4](https://github.com/zackwag/caddy-ui/commit/c80b5a46b323398f25bb2504eb201d6aacc0e71a))

## [3.11.4](https://github.com/zackwag/caddy-ui/compare/v3.11.3...v3.11.4) (2026-12-10)


### Bug Fixes

* use Caddy active health for isolated upstreams ([#621](https://github.com/zackwag/caddy-ui/issues/621)) ([58da5c1](https://github.com/zackwag/caddy-ui/commit/58da5c13ccdc6b2fd75c46c3c4bb83f0c880b50f))

## [3.11.3](https://github.com/zackwag/caddy-ui/compare/v3.11.2...v3.11.3) (2026-12-10)


### Features

* **monitoring:** log why an upstream check failed ([#644](https://github.com/zackwag/caddy-ui/issues/644)) ([6cfd700](https://github.com/zackwag/caddy-ui/commit/6cfd700920073de9da0d6302d87c3bd4a4a859d6))
* **notifications:** add a message editor with preview and reset ([#641](https://github.com/zackwag/caddy-ui/issues/641)) ([ea3833c](https://github.com/zackwag/caddy-ui/commit/ea3833ce9711a67bdc476eaef2e647b0a5365732))
* **notifications:** add Gotify provider ([#638](https://github.com/zackwag/caddy-ui/issues/638)) ([85001ee](https://github.com/zackwag/caddy-ui/commit/85001ee4c194461a5585664b7ebe86eaac47adaa))
* **notifications:** support persisted message templates and priority overrides ([#639](https://github.com/zackwag/caddy-ui/issues/639)) ([0761643](https://github.com/zackwag/caddy-ui/commit/0761643efd00ec1c315e94b82aa6bee903d92a3f))


### Code Refactoring

* **frontend:** give instance status one owner ([#642](https://github.com/zackwag/caddy-ui/issues/642)) ([15617bd](https://github.com/zackwag/caddy-ui/commit/15617bda9145da1d2783eaa06c7e3f617fa7b14f)), closes [#308](https://github.com/zackwag/caddy-ui/issues/308)
* **notifications:** define stable events and template variables ([#593](https://github.com/zackwag/caddy-ui/issues/593)) ([99830a2](https://github.com/zackwag/caddy-ui/commit/99830a225caa10f761526b3246527e5c1b6b9eed))
* **routes:** let the backend define what each route is and supports ([#643](https://github.com/zackwag/caddy-ui/issues/643)) ([91deffe](https://github.com/zackwag/caddy-ui/commit/91deffed5bd7e076a83718dad7e451e9875ffa7a))


### Miscellaneous Chores

* **deps:** bump the production group in /src/frontend with 4 updates ([#647](https://github.com/zackwag/caddy-ui/issues/647)) ([1613af7](https://github.com/zackwag/caddy-ui/commit/1613af78609c66653b9bc68e181216f7443bf1a4))
* release as 3.11.3 ([#649](https://github.com/zackwag/caddy-ui/issues/649)) ([0b24812](https://github.com/zackwag/caddy-ui/commit/0b24812ec743c74e332b002387d6938370bf7a09))

## [3.11.2](https://github.com/zackwag/caddy-ui/compare/v3.11.1...v3.11.2) (2026-12-09)


### Miscellaneous Chores

* **deps:** bump @codemirror/view from 6.43.15 to 6.44.2 in /src/frontend ([#631](https://github.com/zackwag/caddy-ui/issues/631)) ([6c6ac5a](https://github.com/zackwag/caddy-ui/commit/6c6ac5a0e27e3d62a9359b2add529457727cfcba))

## [3.11.1](https://github.com/zackwag/caddy-ui/compare/v3.11.0...v3.11.1) (2026-12-04)


### Features

* add Simplified Chinese (zh-cn) UI translation catalog ([#615](https://github.com/zackwag/caddy-ui/issues/615)) ([6e0cd5f](https://github.com/zackwag/caddy-ui/commit/6e0cd5fe33a6b990329af4e4d0190c27adc54934))


### Miscellaneous Chores

* release as 3.11.1 ([#619](https://github.com/zackwag/caddy-ui/issues/619)) ([0ebaae7](https://github.com/zackwag/caddy-ui/commit/0ebaae718a4ae1c7b1f8ac5ea80dfff98e9ba776))

## [3.11.0](https://github.com/zackwag/caddy-ui/compare/v3.10.1...v3.11.0) (2026-12-03)


### Features

* add linux/arm64 Docker image support ([#611](https://github.com/zackwag/caddy-ui/issues/611)) ([ec5171e](https://github.com/zackwag/caddy-ui/commit/ec5171e03986f36b0d76f14bb5566f4b2c3da68d))
* add linux/arm64 Docker image support ([#612](https://github.com/zackwag/caddy-ui/issues/612)) ([ec5171e](https://github.com/zackwag/caddy-ui/commit/ec5171e03986f36b0d76f14bb5566f4b2c3da68d))

## [3.10.1](https://github.com/zackwag/caddy-ui/compare/v3.10.0...v3.10.1) (2026-12-02)


### Miscellaneous Chores

* **deps:** bump @codemirror/commands from 6.11.1 to 6.11.2 in /src/frontend ([#602](https://github.com/zackwag/caddy-ui/issues/602)) ([62ff309](https://github.com/zackwag/caddy-ui/commit/62ff3091e65c5eadefd3146180ca9f6846d2dbe3))
* **deps:** bump @codemirror/commands in /src/frontend ([62ff309](https://github.com/zackwag/caddy-ui/commit/62ff3091e65c5eadefd3146180ca9f6846d2dbe3))
* **deps:** bump @codemirror/search from 6.7.2 to 6.7.3 in /src/frontend ([#607](https://github.com/zackwag/caddy-ui/issues/607)) ([a894b38](https://github.com/zackwag/caddy-ui/commit/a894b388223187b5cdcb61cbc2dc9c9896f1c5d7))
* **deps:** bump @codemirror/search in /src/frontend ([a894b38](https://github.com/zackwag/caddy-ui/commit/a894b388223187b5cdcb61cbc2dc9c9896f1c5d7))
* **deps:** bump i18next from 27.2.3 to 27.2.10 in /src/frontend ([#598](https://github.com/zackwag/caddy-ui/issues/598)) ([0628759](https://github.com/zackwag/caddy-ui/commit/062875900b7db01ded2057b425c0e58be79a8080))
* **deps:** bump react-router-dom from 7.18.6 to 7.18.7 in /src/frontend ([#606](https://github.com/zackwag/caddy-ui/issues/606)) ([e78cd0d](https://github.com/zackwag/caddy-ui/commit/e78cd0d461967400daaaebca0fb2098f64524e00))
* **deps:** bump react-router-dom in /src/frontend ([e78cd0d](https://github.com/zackwag/caddy-ui/commit/e78cd0d461967400daaaebca0fb2098f64524e00))

## [3.10.0](https://github.com/zackwag/caddy-ui/compare/v3.9.1...v3.10.0) (2026-11-28)


### Features

* **history:** preserve external configuration changes as inspectable diffs  ([#532](https://github.com/zackwag/caddy-ui/issues/532)) ([454b8e8](https://github.com/zackwag/caddy-ui/commit/454b8e86859719e16e951ce12c12109cd7c46d7f))
* **notifications:** notify on unexpected Caddy configuration changes ([#574](https://github.com/zackwag/caddy-ui/issues/574)) ([1ed117e](https://github.com/zackwag/caddy-ui/commit/1ed117e5ed556a152eebbf1652c6199d5e4f70ef))
* **security:** record administrative actions outside Caddyfile history ([#575](https://github.com/zackwag/caddy-ui/issues/575)) ([d838498](https://github.com/zackwag/caddy-ui/commit/d83849865e59e016b71752d0f6f0d21c45b0f8a9))


### Bug Fixes

* untangle the codebase so changes land in one place, and fix the bugs it exposed ([#590](https://github.com/zackwag/caddy-ui/issues/590)) ([fe01566](https://github.com/zackwag/caddy-ui/commit/fe015661f053b6619d025198025a635b75c6af54))


### Documentation

* **dockerhub:** link to the authentication guide instead of inlining it ([#576](https://github.com/zackwag/caddy-ui/issues/576)) ([27b8005](https://github.com/zackwag/caddy-ui/commit/27b80056e2984906d5bbd7f34cfa36e105d4a78e))


### Miscellaneous Chores

* **deps:** bump express-rate-limit from 8.7.4 to 8.7.5 in /src/backend ([#583](https://github.com/zackwag/caddy-ui/issues/583)) ([eeed31f](https://github.com/zackwag/caddy-ui/commit/eeed31fd76b95dc47bd5c43efeed36ff37a3ac58))
* **deps:** bump i18next from 27.1.2 to 27.2.3 in /src/frontend ([#587](https://github.com/zackwag/caddy-ui/issues/587)) ([a9694e6](https://github.com/zackwag/caddy-ui/commit/a9694e61a95820b0942a1c1ae5e946b7e5618af2))
* **deps:** bump react-i18next from 18.0.1 to 18.0.3 in /src/frontend ([#586](https://github.com/zackwag/caddy-ui/issues/586)) ([950adb3](https://github.com/zackwag/caddy-ui/commit/950adb353d83ad166b81842188fc35581e229423))
* **deps:** bump react-router-dom from 7.18.5 to 7.18.6 in /src/frontend ([#585](https://github.com/zackwag/caddy-ui/issues/585)) ([0c73f5f](https://github.com/zackwag/caddy-ui/commit/0c73f5f42a2143701ac340e4fd20f3998ba8c535))

## [3.9.1](https://github.com/zackwag/caddy-ui/compare/v3.9.0...v3.9.1) (2026-11-18)


### Features

* autocomplete snippet completions with tab stops ([#535](https://github.com/zackwag/caddy-ui/issues/535)) ([f8013ee](https://github.com/zackwag/caddy-ui/commit/f8013eef2d031260bb5aa79964eab0a8fe0368ea))
* snippet insertion via context menu in Caddyfile editors ([#534](https://github.com/zackwag/caddy-ui/issues/534)) ([872713f](https://github.com/zackwag/caddy-ui/commit/872713f44e5549c52fd4e222ce64202a8e3ad0b8))


### Bug Fixes

* **backend:** untangle monitoring, notifications and state stores ([#557](https://github.com/zackwag/caddy-ui/issues/557)) ([db42727](https://github.com/zackwag/caddy-ui/commit/db42727200db87581c6d5ee0cb39dfea7c491430))


### Miscellaneous Chores

* **deps:** bump @simplewebauthn/server from 14.0.3 to 14.1.0 in /src/backend ([#563](https://github.com/zackwag/caddy-ui/issues/563)) ([cddbf22](https://github.com/zackwag/caddy-ui/commit/cddbf22dd9419be676b77b30c2b09ca231eae954))
* **deps:** bump express-rate-limit from 8.7.2 to 8.7.3 in /src/backend ([#548](https://github.com/zackwag/caddy-ui/issues/548)) ([ae47d68](https://github.com/zackwag/caddy-ui/commit/ae47d684046f6143f22e35ffc6caeab51f58e0e5))
* **deps:** bump express-rate-limit from 8.7.3 to 8.7.4 in /src/backend ([#561](https://github.com/zackwag/caddy-ui/issues/561)) ([096477e](https://github.com/zackwag/caddy-ui/commit/096477ec4c1901fe69f8e9a6c2df17d6929791b0))
* **deps:** bump i18next from 26.6.0 to 27.0.1 in /src/frontend ([#537](https://github.com/zackwag/caddy-ui/issues/537)) ([81c66d4](https://github.com/zackwag/caddy-ui/commit/81c66d4c86a89b763830eee92120fd82034f94db))
* **deps:** bump i18next from 27.0.1 to 27.1.2 in /src/frontend ([#565](https://github.com/zackwag/caddy-ui/issues/565)) ([dac380e](https://github.com/zackwag/caddy-ui/commit/dac380e1c871e35f7d7f5a81e89820750aa46652))
* **deps:** bump otpauth from 9.5.2 to 9.6.0 in /src/backend ([#552](https://github.com/zackwag/caddy-ui/issues/552)) ([1f9bc78](https://github.com/zackwag/caddy-ui/commit/1f9bc7840963fcd047a52268f2d0e7471b12df05))
* **deps:** bump react-i18next from 17.1.10 to 18.0.0 in /src/frontend ([#544](https://github.com/zackwag/caddy-ui/issues/544)) ([067ed8b](https://github.com/zackwag/caddy-ui/commit/067ed8b4108f2b908e103cc84144bac78272a982))
* **deps:** bump react-i18next from 18.0.0 to 18.0.1 in /src/frontend ([#562](https://github.com/zackwag/caddy-ui/issues/562)) ([f854d68](https://github.com/zackwag/caddy-ui/commit/f854d687193e1ebbbce6a10fef3ecfce61d777b9))
* release as 3.9.1 ([#572](https://github.com/zackwag/caddy-ui/issues/572)) ([a8fbcc3](https://github.com/zackwag/caddy-ui/commit/a8fbcc3337c0fc27275bb492815d895a37abaffc))

## [3.9.0](https://github.com/zackwag/caddy-ui/compare/v3.8.0...v3.9.0) (2026-11-06)


### Features

* context-sensitive autocomplete for Caddyfile editors ([#528](https://github.com/zackwag/caddy-ui/issues/528)) ([5513f7f](https://github.com/zackwag/caddy-ui/commit/5513f7f0da5b509461b4d63ccbdde2672ac5522e))
* **editor:** add four-space Tab indentation and keep tabs on Enter ([#505](https://github.com/zackwag/caddy-ui/issues/505)) ([c8cbe19](https://github.com/zackwag/caddy-ui/commit/c8cbe199e3b017bb5b8f2cd6231e7d703e832aed))
* **editor:** add opt-in vim mode to Caddyfile editors ([#461](https://github.com/zackwag/caddy-ui/issues/461)) ([2f39645](https://github.com/zackwag/caddy-ui/commit/2f39645cff3d9fad48067d1a5d0cc4e5408040a6))
* **editor:** complete bracket pairs and indent new Caddyfile blocks ([#506](https://github.com/zackwag/caddy-ui/issues/506)) ([f36c84b](https://github.com/zackwag/caddy-ui/commit/f36c84b8496eae1dd2290bfbb3a5331359a94d16))
* **editor:** fold Caddyfile blocks in both configuration editors ([#507](https://github.com/zackwag/caddy-ui/issues/507)) ([5f0610a](https://github.com/zackwag/caddy-ui/commit/5f0610af017d2973f4c0ae1b1a8cfb0ac2567e9a))
* **ui:** make brief outages visible in uptime history ([#477](https://github.com/zackwag/caddy-ui/issues/477)) ([11f79b8](https://github.com/zackwag/caddy-ui/commit/11f79b8bd3855dd6d0f533dc2be96b46c11d3887))
* **ui:** open version-matched documentation from the sidebar ([#500](https://github.com/zackwag/caddy-ui/issues/500)) ([0bd8bbb](https://github.com/zackwag/caddy-ui/commit/0bd8bbbb9b361d4a01cded44545b6fadc5c23f9d))


### Bug Fixes

* **ci:** drop queue: max from Documentation concurrency ([#516](https://github.com/zackwag/caddy-ui/issues/516)) ([7756a92](https://github.com/zackwag/caddy-ui/commit/7756a92a4ae67d6877a55fc47c042b3f6867d450))
* **ci:** update docs workflow pin to reachable fork commit ([#529](https://github.com/zackwag/caddy-ui/issues/529)) ([b9b84e7](https://github.com/zackwag/caddy-ui/commit/b9b84e7cca88fcb7b3ca1e2f305a428f3fc486b1))


### Documentation

* align sidebar controls and open the latest release ([#499](https://github.com/zackwag/caddy-ui/issues/499)) ([b4f2087](https://github.com/zackwag/caddy-ui/commit/b4f2087d88e8aa6a9f99d10ffd828b6af6969036))


### Miscellaneous Chores

* **deps:** bump express-rate-limit from 8.7.1 to 8.7.2 in /src/backend ([#524](https://github.com/zackwag/caddy-ui/issues/524)) ([1b6f02f](https://github.com/zackwag/caddy-ui/commit/1b6f02f0fbf631ac9a5d46c2ce318b330e4338cb))
* **deps:** bump i18next from 26.5.10 to 26.6.0 in /src/frontend ([#525](https://github.com/zackwag/caddy-ui/issues/525)) ([e572acc](https://github.com/zackwag/caddy-ui/commit/e572acc128ec4b681264f28b6105dc90ab1af596))
* **deps:** bump react-i18next from 17.1.8 to 17.1.10 in /src/frontend ([#521](https://github.com/zackwag/caddy-ui/issues/521)) ([709e0fa](https://github.com/zackwag/caddy-ui/commit/709e0fae16976e8ff72fc5224da5c04098e36367))
* **deps:** bump react-router-dom from 7.18.4 to 7.18.5 in /src/frontend ([#527](https://github.com/zackwag/caddy-ui/issues/527)) ([9a105ef](https://github.com/zackwag/caddy-ui/commit/9a105efaa9f7f03a102c8940f8b4836985716ac5))

## [3.8.0](https://github.com/zackwag/caddy-ui/compare/v3.7.4...v3.8.0) (2026-11-02)


### Features

* detect external Caddy configuration changes against verified state ([#456](https://github.com/zackwag/caddy-ui/issues/456)) ([eb299ad](https://github.com/zackwag/caddy-ui/commit/eb299ad4ab4078f6c8d4f50d70c611e6ffa2274a))


### Bug Fixes

* **ci:** amend release-please commit with Docker Hub docs to avoid double push ([#512](https://github.com/zackwag/caddy-ui/issues/512)) ([0c644e0](https://github.com/zackwag/caddy-ui/commit/0c644e0be11877dbec8348b2ba22f10ac3de75d0))
* **ci:** revert amend — release-please closes its PR when the commit SHA changes ([98b4bb8](https://github.com/zackwag/caddy-ui/commit/98b4bb84d1f0933e18e9bc042abb138d6eb58834))
* **ci:** revert release-please commit amend ([#513](https://github.com/zackwag/caddy-ui/issues/513)) ([98b4bb8](https://github.com/zackwag/caddy-ui/commit/98b4bb84d1f0933e18e9bc042abb138d6eb58834))
* **dev:** drop the drift fixture's own closed-connection retry ([#510](https://github.com/zackwag/caddy-ui/issues/510)) ([b23895c](https://github.com/zackwag/caddy-ui/commit/b23895c6ea8c2df90295cdb70298226406174e58))
* make admin API route edits conditional on the config they read ([#501](https://github.com/zackwag/caddy-ui/issues/501)) ([89e75ad](https://github.com/zackwag/caddy-ui/commit/89e75ad91b5a8fe524f33e934928a6f9933d238e))
* reject editor saves when the Caddyfile changed since it was loaded ([#502](https://github.com/zackwag/caddy-ui/issues/502)) ([5b1326f](https://github.com/zackwag/caddy-ui/commit/5b1326ff5d66fdc0ddb0edad919e516389e15bc5))
* resend admin API reads on connections Caddy closes during a reload ([#509](https://github.com/zackwag/caddy-ui/issues/509)) ([dc7f9c8](https://github.com/zackwag/caddy-ui/commit/dc7f9c88284464a20bfdb175b287bf62da08d4f4))
* treat timed-out configuration writes as uncertain ([#455](https://github.com/zackwag/caddy-ui/issues/455)) ([9581207](https://github.com/zackwag/caddy-ui/commit/9581207a0317cdd85b84de1170adccae684b0187))


### Miscellaneous Chores

* **dev:** restore complete Dev Container setup for both Linux architectures ([9c8edb2](https://github.com/zackwag/caddy-ui/commit/9c8edb2a6ef8c51957943de194414bfa8d5fd6af))
* **dev:** restore the Dev Container setup with ARM64 mdBook support ([#511](https://github.com/zackwag/caddy-ui/issues/511)) ([9c8edb2](https://github.com/zackwag/caddy-ui/commit/9c8edb2a6ef8c51957943de194414bfa8d5fd6af))

## [3.7.4](https://github.com/zackwag/caddy-ui/compare/v3.7.3...v3.7.4) (2026-10-28)


### Bug Fixes

* **security:** add an HTTP-compatible frontend Content Security Policy ([#492](https://github.com/zackwag/caddy-ui/issues/492)) ([4cbdd6b](https://github.com/zackwag/caddy-ui/commit/4cbdd6bec5cae05305927185b0f0f9ab0781fa84))
* **ui:** serve IBM Plex fonts locally instead of using Google Fonts ([#494](https://github.com/zackwag/caddy-ui/issues/494)) ([a7906e5](https://github.com/zackwag/caddy-ui/commit/a7906e5d20bb2feaea77806c31546ef7d6516994))

## [3.7.3](https://github.com/zackwag/caddy-ui/compare/v3.7.2...v3.7.3) (2026-10-28)


### Bug Fixes

* node26 runtime alignment ([#488](https://github.com/zackwag/caddy-ui/issues/488)) ([f54f9a8](https://github.com/zackwag/caddy-ui/commit/f54f9a80d785698363a67ead4f46ce243621fbb9))
* **security:** prevent in-memory instance mutation on failed save ([#489](https://github.com/zackwag/caddy-ui/issues/489)) ([1d54a9d](https://github.com/zackwag/caddy-ui/commit/1d54a9d73970fef9157a5429febe7bf0d9456ebe))
* Update Dockerfile to Node 26-alpine ([#427](https://github.com/zackwag/caddy-ui/issues/427)) ([33c5218](https://github.com/zackwag/caddy-ui/commit/33c5218d782d9228024167b78295ca334e23b8a7))


### Documentation

* generate release table from changelog at build time ([#475](https://github.com/zackwag/caddy-ui/issues/475)) ([c35136a](https://github.com/zackwag/caddy-ui/commit/c35136aed9c67e231ee2cbc4bf708232d5b2d85e))
* publish versioned online documentation ([#411](https://github.com/zackwag/caddy-ui/issues/411)) ([d81f0ba](https://github.com/zackwag/caddy-ui/commit/d81f0ba06117192f601ea482987a3224b6b8477e))


### Miscellaneous Chores

* **deps:** bump @codemirror/view from 6.43.14 to 6.43.15 in /src/frontend ([#483](https://github.com/zackwag/caddy-ui/issues/483)) ([f612b4d](https://github.com/zackwag/caddy-ui/commit/f612b4d47106c1ced27bc3b78ace0015330176e2))
* **deps:** bump i18next from 26.5.2 to 26.5.10 in /src/frontend ([#485](https://github.com/zackwag/caddy-ui/issues/485)) ([73188f1](https://github.com/zackwag/caddy-ui/commit/73188f1ee2cf19591f4f3f98120c20afef789218))
* **deps:** bump react-i18next from 17.1.0 to 17.1.8 in /src/frontend ([#479](https://github.com/zackwag/caddy-ui/issues/479)) ([73c03a6](https://github.com/zackwag/caddy-ui/commit/73c03a614dc7d644a89e638b929de63c50f2c4f7))

## [3.7.2](https://github.com/zackwag/caddy-ui/compare/v3.7.1...v3.7.2) (2026-10-27)


### Bug Fixes

* **security:** update dependencies and confine history paths ([#468](https://github.com/zackwag/caddy-ui/issues/468)) ([ff5d0d4](https://github.com/zackwag/caddy-ui/commit/ff5d0d474004c1ab719e7e9ad118143a544b1231))

## [3.7.1](https://github.com/zackwag/caddy-ui/compare/v3.7.0...v3.7.1) (2026-10-26)


### Bug Fixes

* **ci:** prevent beta builds from overwriting the edge channel ([#440](https://github.com/zackwag/caddy-ui/issues/440)) ([91ec9b6](https://github.com/zackwag/caddy-ui/commit/91ec9b686c63040559b2ad4301963d3a9bf33879))
* explain CADDY_UI_EXTERNAL_URL rejections at sign-in ([#443](https://github.com/zackwag/caddy-ui/issues/443)) ([1e0f183](https://github.com/zackwag/caddy-ui/commit/1e0f183f158ca5a22ad7d8b96771232e91f5f1b0))
* verify persisted and live configuration after UI-managed changes ([#454](https://github.com/zackwag/caddy-ui/issues/454)) ([2c96115](https://github.com/zackwag/caddy-ui/commit/2c96115ec074420885e08201bc33c391fec5d628))
* webhook retry tests no longer need 127.0.0.2 ([#464](https://github.com/zackwag/caddy-ui/issues/464)) ([386f51e](https://github.com/zackwag/caddy-ui/commit/386f51e42524182725b37e45ca3a1601b70ee95f))


### Miscellaneous Chores

* **deps:** bump body-parser from 2.3.0 to 2.4.0 in /src/backend ([#460](https://github.com/zackwag/caddy-ui/issues/460)) ([21c26b3](https://github.com/zackwag/caddy-ui/commit/21c26b35f2ac763d3eb660bed7c71451e82abe2d))

## [3.7.0](https://github.com/zackwag/caddy-ui/compare/v3.6.10...v3.7.0) (2026-10-22)


### Features

* add TOTP authentication and strengthen credential verification ([#412](https://github.com/zackwag/caddy-ui/issues/412)) ([94d9d10](https://github.com/zackwag/caddy-ui/commit/94d9d109b79b1c2105ced576c5254f060772ee1c))

## [3.6.10](https://github.com/zackwag/caddy-ui/compare/v3.6.9...v3.6.10) (2026-10-22)


### Bug Fixes

* support comma-separated origins in CADDY_UI_EXTERNAL_URL ([#419](https://github.com/zackwag/caddy-ui/issues/419)) ([d356427](https://github.com/zackwag/caddy-ui/commit/d3564277728ab975fdf87435e574a435d7d98ce7))

## [3.6.9](https://github.com/zackwag/caddy-ui/compare/v3.6.8...v3.6.9) (2026-10-22)


### Bug Fixes

* serve maintenance pages from a backend endpoint instead of inlining HTML ([#417](https://github.com/zackwag/caddy-ui/issues/417)) ([ea94f3c](https://github.com/zackwag/caddy-ui/commit/ea94f3c214bf1d6739d7f983bfdcc908201996d0))

## [3.6.8](https://github.com/zackwag/caddy-ui/compare/v3.6.7...v3.6.8) (2026-10-22)


### Bug Fixes

* correct healthcheck endpoints for both images ([#420](https://github.com/zackwag/caddy-ui/issues/420)) ([4d75e57](https://github.com/zackwag/caddy-ui/commit/4d75e576b5093bdddaa9f4c984cc8e32c90c7642))

## [3.6.7](https://github.com/zackwag/caddy-ui/compare/v3.6.6...v3.6.7) (2026-10-22)


### Bug Fixes

* explicit backend healthcheck through IPv4 ([#414](https://github.com/zackwag/caddy-ui/issues/414)) ([61b534e](https://github.com/zackwag/caddy-ui/commit/61b534e1da8ce4c1ae4c9e0b4888cf47e2984d0a))

## [3.6.6](https://github.com/zackwag/caddy-ui/compare/v3.6.5...v3.6.6) (2026-10-21)


### Bug Fixes

* add Docker healthchecks to backend and frontend images ([#410](https://github.com/zackwag/caddy-ui/issues/410)) ([21b14ab](https://github.com/zackwag/caddy-ui/commit/21b14abbbe253c2d109b00f34b0d09f8203aeafc))

## [3.6.5](https://github.com/zackwag/caddy-ui/compare/v3.6.4...v3.6.5) (2026-10-21)


### Bug Fixes

* use the Caddyfile scanner for site blocks, sorting and titles ([#405](https://github.com/zackwag/caddy-ui/issues/405)) ([8e6cb17](https://github.com/zackwag/caddy-ui/commit/8e6cb172d9d4ca4d83c30fa2c267800a8a5a3057))

## [3.6.4](https://github.com/zackwag/caddy-ui/compare/v3.6.3...v3.6.4) (2026-10-21)


### Bug Fixes

* harden logging configuration validation and preserve file style ([#406](https://github.com/zackwag/caddy-ui/issues/406)) ([0e41570](https://github.com/zackwag/caddy-ui/commit/0e41570b62c83f450a97e739ddac6a1550dc85a7))

## [3.6.3](https://github.com/zackwag/caddy-ui/compare/v3.6.2...v3.6.3) (2026-10-21)


### Bug Fixes

* distinguish unavailable Caddy logs from empty files ([#400](https://github.com/zackwag/caddy-ui/issues/400)) ([5a6abae](https://github.com/zackwag/caddy-ui/commit/5a6abaedc01c715ec47ca92316fc0ff7c52cefa5))

## [3.6.2](https://github.com/zackwag/caddy-ui/compare/v3.6.1...v3.6.2) (2026-10-21)


### Bug Fixes

* respect Caddyfile syntax when reading and updating logging ([#398](https://github.com/zackwag/caddy-ui/issues/398)) ([9b45336](https://github.com/zackwag/caddy-ui/commit/9b453366a3e747f8b47cd4f7f31421febae3fe18))

## [3.6.1](https://github.com/zackwag/caddy-ui/compare/v3.6.0...v3.6.1) (2026-10-21)


### Miscellaneous Chores

* **deps:** bump i18next from 26.4.4 to 26.5.2 in /src/frontend ([#395](https://github.com/zackwag/caddy-ui/issues/395)) ([e3ef92c](https://github.com/zackwag/caddy-ui/commit/e3ef92c95b6a82eccdaa3b7b28c77100e931c673))
* **deps:** bump ipaddr.js from 1.9.1 to 2.5.0 in /src/backend ([#390](https://github.com/zackwag/caddy-ui/issues/390)) ([6d826d1](https://github.com/zackwag/caddy-ui/commit/6d826d17563c8184ccf23aa6e25c6e2d26d62876))
* **deps:** bump react from 19.3.0 to 19.3.1 in /src/frontend ([#384](https://github.com/zackwag/caddy-ui/issues/384)) ([573d660](https://github.com/zackwag/caddy-ui/commit/573d660f10ede3057043ace5942d9d73644b73e2))
* **deps:** bump react-i18next from 17.0.16 to 17.1.0 in /src/frontend ([#392](https://github.com/zackwag/caddy-ui/issues/392)) ([e69e530](https://github.com/zackwag/caddy-ui/commit/e69e530338cd8eab05e34832e2166d32af257141))

## [3.6.0](https://github.com/zackwag/caddy-ui/compare/v3.5.0...v3.6.0) (2026-10-20)


### Features

* attribute saved Caddyfile versions to authenticated identities ([#373](https://github.com/zackwag/caddy-ui/issues/373)) ([57caad0](https://github.com/zackwag/caddy-ui/commit/57caad0a043e3c75cb6886034a8d883d6b56ecc3))

## [3.5.0](https://github.com/zackwag/caddy-ui/compare/v3.4.0...v3.5.0) (2026-10-20)


### Features

* add authentication event notifications ([#372](https://github.com/zackwag/caddy-ui/issues/372)) ([73d4e0f](https://github.com/zackwag/caddy-ui/commit/73d4e0fbfea688cf90d5d759e3d021b30b007457))

## [3.4.0](https://github.com/zackwag/caddy-ui/compare/v3.3.0...v3.4.0) (2026-10-20)


### Features

* add HTTPS passkey sign-in and management ([#363](https://github.com/zackwag/caddy-ui/issues/363)) ([ac8ece3](https://github.com/zackwag/caddy-ui/commit/ac8ece3cf5407d088e70910ba1159e9858c36804))
* derive default route titles from hostnames ([#371](https://github.com/zackwag/caddy-ui/issues/371)) ([5f0d7c3](https://github.com/zackwag/caddy-ui/commit/5f0d7c3443a4d3824c503e053ca980d0ba98d12f))
* preserve client rate limits through trusted proxies ([#356](https://github.com/zackwag/caddy-ui/issues/356)) ([645df19](https://github.com/zackwag/caddy-ui/commit/645df19b4d6def91aeec5885d84261f1692dfaff))

## [3.3.0](https://github.com/zackwag/caddy-ui/compare/v3.2.1...v3.3.0) (2026-10-19)


### Features

* add security settings and administrator credential updates ([#362](https://github.com/zackwag/caddy-ui/issues/362)) ([5a13b7f](https://github.com/zackwag/caddy-ui/commit/5a13b7fab74f8b6fce9c55b22eb45245ca2a0a51))

## [3.2.1](https://github.com/zackwag/caddy-ui/compare/v3.2.0...v3.2.1) (2026-10-19)


### Bug Fixes

* poll for stopped Caddy status in capture script ([#366](https://github.com/zackwag/caddy-ui/issues/366)) ([a709179](https://github.com/zackwag/caddy-ui/commit/a70917922290005351a566c175eb9370040e8e56))

## [3.2.0](https://github.com/zackwag/caddy-ui/compare/v3.1.3...v3.2.0) (2026-10-19)


### Features

* retry failed upstream notifications ([#351](https://github.com/zackwag/caddy-ui/issues/351)) ([23ea7c8](https://github.com/zackwag/caddy-ui/commit/23ea7c8732e761ab802f591d39c9cf2e8c7603d6))


### Bug Fixes

* increase capture polling intervals to avoid rate limiting ([#364](https://github.com/zackwag/caddy-ui/issues/364)) ([1deef42](https://github.com/zackwag/caddy-ui/commit/1deef428b939d60c7183cb646d07dc8946d2b1a1))

## [3.1.3](https://github.com/zackwag/caddy-ui/compare/v3.1.2...v3.1.3) (2026-10-19)


### Bug Fixes

* avoid CodeQL parse error in playground HMR cleanup ([#350](https://github.com/zackwag/caddy-ui/issues/350)) ([ae6dad2](https://github.com/zackwag/caddy-ui/commit/ae6dad27f7a0803abb94e5f0e319da361ced9303))
* poll for empty server count in capture script ([#360](https://github.com/zackwag/caddy-ui/issues/360)) ([ba4eaec](https://github.com/zackwag/caddy-ui/commit/ba4eaec6852d7d76e9db16830ab283c5debaa099))
* poll for orphaned certificate status in capture script ([#358](https://github.com/zackwag/caddy-ui/issues/358)) ([04949eb](https://github.com/zackwag/caddy-ui/commit/04949eb404ca477fa95da41770479f6ca5c46cb3))

## [3.1.2](https://github.com/zackwag/caddy-ui/compare/v3.1.1...v3.1.2) (2026-10-19)


### Bug Fixes

* isolate notification categories so one failure does not skip the rest ([#349](https://github.com/zackwag/caddy-ui/issues/349)) ([f6bf709](https://github.com/zackwag/caddy-ui/commit/f6bf7093e10d181813231ab6a61bdd82383d1128))

## [3.1.1](https://github.com/zackwag/caddy-ui/compare/v3.1.0...v3.1.1) (2026-10-19)


### Bug Fixes

* reject navigations to /api/auth/csrf to prevent session replacement ([#353](https://github.com/zackwag/caddy-ui/issues/353)) ([2a347e9](https://github.com/zackwag/caddy-ui/commit/2a347e9c3b2ec4491e431cc018da0bb152843f92)), closes [#286](https://github.com/zackwag/caddy-ui/issues/286)

## [3.1.0](https://github.com/zackwag/caddy-ui/compare/v3.0.2...v3.1.0) (2026-10-19)


### Features

* add opt-in es-ES translations ([#341](https://github.com/zackwag/caddy-ui/issues/341)) ([8e489de](https://github.com/zackwag/caddy-ui/commit/8e489de4f84bfcc38a04324005835213173752c0))
* default API token requests to the token's only instance ([#338](https://github.com/zackwag/caddy-ui/issues/338)) ([284e0f4](https://github.com/zackwag/caddy-ui/commit/284e0f4ff4a86892d037827f63652b886141ba3b)), closes [#337](https://github.com/zackwag/caddy-ui/issues/337)
* notify before API tokens expire ([#336](https://github.com/zackwag/caddy-ui/issues/336)) ([d4396c2](https://github.com/zackwag/caddy-ui/commit/d4396c2368d6c4779e5a0c1457f6a128fe4e4a47)), closes [#335](https://github.com/zackwag/caddy-ui/issues/335)


### Code Refactoring

* share configuration reads and upstream checks across requests and monitors ([#334](https://github.com/zackwag/caddy-ui/issues/334)) ([912f6a0](https://github.com/zackwag/caddy-ui/commit/912f6a022625396b4b82fe15313718e362d81e79)), closes [#307](https://github.com/zackwag/caddy-ui/issues/307)

## [3.0.2](https://github.com/zackwag/caddy-ui/compare/v3.0.1...v3.0.2) (2026-10-19)


### Bug Fixes

* complete reviewed German translations ([#339](https://github.com/zackwag/caddy-ui/issues/339)) ([c4b0e32](https://github.com/zackwag/caddy-ui/commit/c4b0e32a59917d84e769721cc83254bc1cfd4ee5))

## [3.0.1](https://github.com/zackwag/caddy-ui/compare/v3.0.0...v3.0.1) (2026-10-18)


### Bug Fixes

* keep route notes per instance and notification settings instance-free ([#325](https://github.com/zackwag/caddy-ui/issues/325)) ([afb0e49](https://github.com/zackwag/caddy-ui/commit/afb0e492417f8214fbe13d8fcbc56506f737e847))

## [3.0.0](https://github.com/zackwag/caddy-ui/compare/v2.29.7...v3.0.0) (2026-10-18)


### ⚠ BREAKING CHANGES

* harden authentication flow ([#311](https://github.com/zackwag/caddy-ui/issues/311))

### Bug Fixes

* authed api ([#316](https://github.com/zackwag/caddy-ui/issues/316)) ([78f87fe](https://github.com/zackwag/caddy-ui/commit/78f87fe1c89cd91bb18b7c5686a5724552817f9a))
* harden authentication flow ([#311](https://github.com/zackwag/caddy-ui/issues/311)) ([dcb1b51](https://github.com/zackwag/caddy-ui/commit/dcb1b513bea501ec79fb2346af4cb180bfea6d1a))
* treat a missing Caddy data directory as no certificates ([#327](https://github.com/zackwag/caddy-ui/issues/327)) ([b9e0da9](https://github.com/zackwag/caddy-ui/commit/b9e0da98c3b792deb390092b3d17f402029d4238))

## [2.29.7](https://github.com/zackwag/caddy-ui/compare/v2.29.6...v2.29.7) (2026-10-18)


### Bug Fixes

* give every Caddyfile change the same save, reload and rollback guarantees ([#324](https://github.com/zackwag/caddy-ui/issues/324)) ([8be5c20](https://github.com/zackwag/caddy-ui/commit/8be5c20dfa66ab4984e5bea1eb8adc80a6fdd48c))

## [2.29.6](https://github.com/zackwag/caddy-ui/compare/v2.29.5...v2.29.6) (2026-10-18)


### Bug Fixes

* link edge and beta update badges to the commits since the running build ([#322](https://github.com/zackwag/caddy-ui/issues/322)) ([41559a7](https://github.com/zackwag/caddy-ui/commit/41559a755a9abd884402743f4c37696d7f23f3e2))

## [2.29.5](https://github.com/zackwag/caddy-ui/compare/v2.29.4...v2.29.5) (2026-10-18)


### Bug Fixes

* distinguish empty routes and certificates from unavailable data ([#318](https://github.com/zackwag/caddy-ui/issues/318)) ([ac2d4a5](https://github.com/zackwag/caddy-ui/commit/ac2d4a5db18efde82a2eb61c29e97f0e160078c3))
* stop treating unreadable notes, history and cert storage as empty ([#319](https://github.com/zackwag/caddy-ui/issues/319)) ([f04d1aa](https://github.com/zackwag/caddy-ui/commit/f04d1aaec15b9c93d3a5113d744243ad90cce2a7))

## [2.29.4](https://github.com/zackwag/caddy-ui/compare/v2.29.3...v2.29.4) (2026-10-18)


### Bug Fixes

* isolate maintenance state and restoration per Caddy instance ([#315](https://github.com/zackwag/caddy-ui/issues/315)) ([4d30670](https://github.com/zackwag/caddy-ui/commit/4d306709fd687b003f682a3771bcd993808743ea))

## [2.29.3](https://github.com/zackwag/caddy-ui/compare/v2.29.2...v2.29.3) (2026-10-18)


### Bug Fixes

* reject explicitly unknown Caddy instance selections ([#312](https://github.com/zackwag/caddy-ui/issues/312)) ([798abec](https://github.com/zackwag/caddy-ui/commit/798abecea86458461e6fee1ebd6849bf32a08581))
* stop health reads from adding uptime history samples ([#313](https://github.com/zackwag/caddy-ui/issues/313)) ([f3a03fc](https://github.com/zackwag/caddy-ui/commit/f3a03fca9dfb4d089a207a785057c81ebd16d7c5))

## [2.29.2](https://github.com/zackwag/caddy-ui/compare/v2.29.1...v2.29.2) (2026-10-16)


### Bug Fixes

* improve Routes discoverability and prevent action-button wrapping ([#297](https://github.com/zackwag/caddy-ui/issues/297)) ([d16b759](https://github.com/zackwag/caddy-ui/commit/d16b759ddf8d6a988653d7a484919a1d0182ed13))

## [2.29.1](https://github.com/zackwag/caddy-ui/compare/v2.29.0...v2.29.1) (2026-10-16)


### Bug Fixes

* refuse startup when authentication is partially configured ([#292](https://github.com/zackwag/caddy-ui/issues/292)) ([d8a3d1f](https://github.com/zackwag/caddy-ui/commit/d8a3d1f1ec9d046bfa5d24f524cdc801130b0dca))
* show instance names beside dashboard server IDs ([#295](https://github.com/zackwag/caddy-ui/issues/295)) ([e324b36](https://github.com/zackwag/caddy-ui/commit/e324b364ba06374f93ab218a7b9e4fbbcfedc68a))

## [2.29.0](https://github.com/zackwag/caddy-ui/compare/v2.28.0...v2.29.0) (2026-10-16)


### Features

* add german translation ([#296](https://github.com/zackwag/caddy-ui/issues/296)) ([13b9ddd](https://github.com/zackwag/caddy-ui/commit/13b9ddd0fa93735cc85b6d0c599058c391a567e4))
* **dev:** expand localization playground coverage to 285 keys ([#293](https://github.com/zackwag/caddy-ui/issues/293)) ([5e6f4a0](https://github.com/zackwag/caddy-ui/commit/5e6f4a0c76b19597c52b5a7562284cdcbe2315c1))

## [2.28.0](https://github.com/zackwag/caddy-ui/compare/v2.27.2...v2.28.0) (2026-10-16)


### Features

* allow private-network notification destinations ([#272](https://github.com/zackwag/caddy-ui/issues/272)) ([d33d894](https://github.com/zackwag/caddy-ui/commit/d33d894a3a058dbf2e9d2eaf8ee0964f2af8859f))


### Bug Fixes

* reject cross-site writes and drop permissive CORS ([#275](https://github.com/zackwag/caddy-ui/issues/275)) ([fa1a72a](https://github.com/zackwag/caddy-ui/commit/fa1a72a935fdaee7fe8dc9e0dd03338521978f21))

## [2.27.2](https://github.com/zackwag/caddy-ui/compare/v2.27.1...v2.27.2) (2026-10-16)


### Performance Improvements

* compress and cache frontend assets in nginx ([#284](https://github.com/zackwag/caddy-ui/issues/284)) ([b10d174](https://github.com/zackwag/caddy-ui/commit/b10d1743069e9551d4c69dd1ead20d9769434b26))

## [2.27.1](https://github.com/zackwag/caddy-ui/compare/v2.27.0...v2.27.1) (2026-10-16)


### Miscellaneous Chores

* **deps:** bump i18next from 26.4.3 to 26.4.4 in /src/frontend ([#281](https://github.com/zackwag/caddy-ui/issues/281)) ([b8f6bc4](https://github.com/zackwag/caddy-ui/commit/b8f6bc4f4cf8d507e33198971d2847263b207abe))
* move playground tests to dev/ ([#283](https://github.com/zackwag/caddy-ui/issues/283)) ([a977e7d](https://github.com/zackwag/caddy-ui/commit/a977e7d2926c5824bb3b49faedd39dc6261535db))
* reorganize application packages and development tooling ([#264](https://github.com/zackwag/caddy-ui/issues/264)) ([1bee573](https://github.com/zackwag/caddy-ui/commit/1bee573333a166b5de1ac4dcbc05df48b837be15))

## [2.27.0](https://github.com/zackwag/caddy-ui/compare/v2.26.1...v2.27.0) (2026-10-16)


### Features

* **i18n:** add Spanish (Mexico) locale skeleton and support region subtags ([#273](https://github.com/zackwag/caddy-ui/issues/273)) ([324d14f](https://github.com/zackwag/caddy-ui/commit/324d14fbe2b685185132b7352548d88bdd153629))

## [2.26.1](https://github.com/zackwag/caddy-ui/compare/v2.26.0...v2.26.1) (2026-10-16)


### Bug Fixes

* **docs:** update screenshot fixture for new /languages response shape ([#270](https://github.com/zackwag/caddy-ui/issues/270)) ([2c3d4f9](https://github.com/zackwag/caddy-ui/commit/2c3d4f99888d6c3032cfae90a4c456183733b82c))

## [2.26.0](https://github.com/zackwag/caddy-ui/compare/v2.25.3...v2.26.0) (2026-10-16)


### Features

* **i18n:** Enable reviewed languages and opt-in Arabic fonts ([#250](https://github.com/zackwag/caddy-ui/issues/250)) ([587aa9f](https://github.com/zackwag/caddy-ui/commit/587aa9f812f10562c528b7f3ec7dcb22711eeb58))

## [2.25.3](https://github.com/zackwag/caddy-ui/compare/v2.25.2...v2.25.3) (2026-10-16)


### Bug Fixes

* keep language picker label from overflowing ([#267](https://github.com/zackwag/caddy-ui/issues/267)) ([2f6a706](https://github.com/zackwag/caddy-ui/commit/2f6a70671167d9b6adbf40ae69445948acb6a8f7))

## [2.25.2](https://github.com/zackwag/caddy-ui/compare/v2.25.1...v2.25.2) (2026-10-16)


### Bug Fixes

* replace font-dependent UI symbols with custom SVG icons ([#259](https://github.com/zackwag/caddy-ui/issues/259)) ([0db2e49](https://github.com/zackwag/caddy-ui/commit/0db2e490c33568b8f0cfd0b4866648f31ae92fc1))

## [2.25.1](https://github.com/zackwag/caddy-ui/compare/v2.25.0...v2.25.1) (2026-10-16)


### Bug Fixes

* **e2e:** prevent navigation and Docker network startup races ([#255](https://github.com/zackwag/caddy-ui/issues/255)) ([fcbd909](https://github.com/zackwag/caddy-ui/commit/fcbd90999c884bcf250082800ee266ada860433f))

## [2.25.0](https://github.com/zackwag/caddy-ui/compare/v2.24.0...v2.25.0) (2026-10-15)


### Features

* **docs:** generate screenshots with Playwright during docs build ([#251](https://github.com/zackwag/caddy-ui/issues/251)) ([4b64049](https://github.com/zackwag/caddy-ui/commit/4b64049cae873a6d208335631121123c13a9ac72))

## [2.24.0](https://github.com/zackwag/caddy-ui/compare/v2.23.0...v2.24.0) (2026-10-15)


### Features

* **dev:** expand localization playground coverage ([#252](https://github.com/zackwag/caddy-ui/issues/252)) ([01e9e9a](https://github.com/zackwag/caddy-ui/commit/01e9e9a5b817d8617b7785b1868a4ef8966cd5b0))

## [2.23.0](https://github.com/zackwag/caddy-ui/compare/v2.22.0...v2.23.0) (2026-10-15)


### Features

* **i18n:** add reviewed Arabic catalog and RTL interface ([#247](https://github.com/zackwag/caddy-ui/issues/247)) ([8ce3300](https://github.com/zackwag/caddy-ui/commit/8ce3300e0e1e4b5c220641897d2280a272ced8f8))

## [2.22.0](https://github.com/zackwag/caddy-ui/compare/v2.21.6...v2.22.0) (2026-10-15)


### Features

* **dev:** add a localization playground with real component previews ([#229](https://github.com/zackwag/caddy-ui/issues/229)) ([03bc106](https://github.com/zackwag/caddy-ui/commit/03bc1063f57ae5e432811e787228e3abf4fac8e5))

## [2.21.6](https://github.com/zackwag/caddy-ui/compare/v2.21.5...v2.21.6) (2026-10-14)


### Reverts

* remove redundant #closed flag from FixtureScope ([#234](https://github.com/zackwag/caddy-ui/issues/234)) ([bbbc119](https://github.com/zackwag/caddy-ui/commit/bbbc11904efd7dd7d9e0dbc3f1be80ef6b45a34a))

## [2.21.5](https://github.com/zackwag/caddy-ui/compare/v2.21.4...v2.21.5) (2026-10-14)


### Bug Fixes

* harden error handling in API client, instances, and error registry ([#231](https://github.com/zackwag/caddy-ui/issues/231)) ([d5ce4f9](https://github.com/zackwag/caddy-ui/commit/d5ce4f9765e5b23094ff25578696362f37f86a36))

## [2.21.4](https://github.com/zackwag/caddy-ui/compare/v2.21.3...v2.21.4) (2026-10-13)


### Bug Fixes

* localize error feedback and centralize notification policies ([#222](https://github.com/zackwag/caddy-ui/issues/222)) ([8f26738](https://github.com/zackwag/caddy-ui/commit/8f26738335e6b6ea28acf76cd013c3d0e8e554b4))

## [2.21.3](https://github.com/zackwag/caddy-ui/compare/v2.21.2...v2.21.3) (2026-10-13)


### Bug Fixes

* centralize backend error contracts and diagnostics ([#221](https://github.com/zackwag/caddy-ui/issues/221)) ([07af6c3](https://github.com/zackwag/caddy-ui/commit/07af6c35ed605f5f5f30c66970ca509d4dc0b951))

## [2.21.2](https://github.com/zackwag/caddy-ui/compare/v2.21.1...v2.21.2) (2026-10-13)


### Reverts

* restore Caddy instance URL behavior ([4d07537](https://github.com/zackwag/caddy-ui/commit/4d07537c747922b2e7fc6f0d5f91a4a74456e3d7))
* restore Caddy instance URL behavior pending security review ([#219](https://github.com/zackwag/caddy-ui/issues/219)) ([4d07537](https://github.com/zackwag/caddy-ui/commit/4d07537c747922b2e7fc6f0d5f91a4a74456e3d7))

## [2.21.1](https://github.com/zackwag/caddy-ui/compare/v2.21.0...v2.21.1) (2026-10-13)


### Bug Fixes

* restrict Caddy admin requests and harden documentation tooling ([#216](https://github.com/zackwag/caddy-ui/issues/216)) ([a4074db](https://github.com/zackwag/caddy-ui/commit/a4074db6e79580538bc3067791eaadbdaea2648d))

## [2.21.0](https://github.com/zackwag/caddy-ui/compare/v2.20.2...v2.21.0) (2026-10-13)


### Features

* add localization foundation ([#202](https://github.com/zackwag/caddy-ui/issues/202)) ([3afc5f0](https://github.com/zackwag/caddy-ui/commit/3afc5f0e1b335f56a711c818341d46ec4b4f4ce0))

## [2.20.2](https://github.com/zackwag/caddy-ui/compare/v2.20.1...v2.20.2) (2026-10-13)


### Bug Fixes

* report stopped Caddy instances as offline ([#213](https://github.com/zackwag/caddy-ui/issues/213)) ([05674e3](https://github.com/zackwag/caddy-ui/commit/05674e3a85616a5641be4daf64a879191134add6))


### Miscellaneous Chores

* **dev:** add disposable Caddy integration environment ([#208](https://github.com/zackwag/caddy-ui/issues/208)) ([fa90d95](https://github.com/zackwag/caddy-ui/commit/fa90d953e3426cc835f30aebfc663f4ef923d824))

## [2.20.1](https://github.com/zackwag/caddy-ui/compare/v2.20.0...v2.20.1) (2026-10-12)


### Bug Fixes

* improve Caddyfile editor layout, version history UX and faulty `dev` version ([#210](https://github.com/zackwag/caddy-ui/issues/210)) ([4f565fe](https://github.com/zackwag/caddy-ui/commit/4f565fe5c653e74b2c16fa0e2432f413c9ef7139))

## [2.20.0](https://github.com/zackwag/caddy-ui/compare/v2.19.0...v2.20.0) (2026-10-12)


### Features

* add caddy-ui application logs ([#201](https://github.com/zackwag/caddy-ui/issues/201)) ([c8248af](https://github.com/zackwag/caddy-ui/commit/c8248afdd316199a79dd749366345e93eb370a97))

## [2.19.0](https://github.com/zackwag/caddy-ui/compare/v2.18.0...v2.19.0) (2026-10-11)


### Features

* restructure the Dashboard's servers card around labels and Server IDs ([#193](https://github.com/zackwag/caddy-ui/issues/193)) ([65c79b8](https://github.com/zackwag/caddy-ui/commit/65c79b8d6c2f65ec1e7daf78447dbc2e50eaa25b))

## [2.18.0](https://github.com/zackwag/caddy-ui/compare/v2.17.4...v2.18.0) (2026-10-11)


### Features

* send a notification when a new caddy/ui release is available ([#191](https://github.com/zackwag/caddy-ui/issues/191)) ([5ff9615](https://github.com/zackwag/caddy-ui/commit/5ff9615540053808bc1fcfa5812d61fe89000a22))

## [2.17.4](https://github.com/zackwag/caddy-ui/compare/v2.17.3...v2.17.4) (2026-10-11)


### Bug Fixes

* don't prefix edge, beta, and dev builds with "v" in the sidebar ([#190](https://github.com/zackwag/caddy-ui/issues/190)) ([3e89485](https://github.com/zackwag/caddy-ui/commit/3e894858e28e42f8f19789e8539b189c7c4d7a57))

## [2.17.3](https://github.com/zackwag/caddy-ui/compare/v2.17.2...v2.17.3) (2026-10-11)


### Bug Fixes

* keep server labels per instance ([#189](https://github.com/zackwag/caddy-ui/issues/189)) ([c120722](https://github.com/zackwag/caddy-ui/commit/c1207222a42e32a104dfb237c623053531d6ce35))

## [2.17.2](https://github.com/zackwag/caddy-ui/compare/v2.17.1...v2.17.2) (2026-10-11)


### Bug Fixes

* refuse to add routes to a server ID that Caddy doesn't have ([#188](https://github.com/zackwag/caddy-ui/issues/188)) ([a61ef60](https://github.com/zackwag/caddy-ui/commit/a61ef602b4813a4dc1e12b3702a2ae7fc53d3d46))

## [2.17.1](https://github.com/zackwag/caddy-ui/compare/v2.17.0...v2.17.1) (2026-10-11)


### Bug Fixes

* roll back route edits that Caddy rejects ([#187](https://github.com/zackwag/caddy-ui/issues/187)) ([059bb4b](https://github.com/zackwag/caddy-ui/commit/059bb4b5644643a02c605bb299fd400890d75fdc))

## [2.17.0](https://github.com/zackwag/caddy-ui/compare/v2.16.0...v2.17.0) (2026-10-11)


### Features

* show an update badge when a newer caddy-ui image is published ([#183](https://github.com/zackwag/caddy-ui/issues/183)) ([c6a3f0f](https://github.com/zackwag/caddy-ui/commit/c6a3f0fe49dc347c9ab9cba51d93d6fa98df5d54))

## [2.16.0](https://github.com/zackwag/caddy-ui/compare/v2.15.0...v2.16.0) (2026-10-11)


### Features

* show Dashboard server labels next to primary server IDs ([#184](https://github.com/zackwag/caddy-ui/issues/184)) ([38c2fe9](https://github.com/zackwag/caddy-ui/commit/38c2fe931f32b08bb931a1b1601e934b9ff049ea))

## [2.15.0](https://github.com/zackwag/caddy-ui/compare/v2.14.0...v2.15.0) (2026-10-11)


### Features

* clarify primary server ID and pick it from Caddy's live servers ([#181](https://github.com/zackwag/caddy-ui/issues/181)) ([cf5d2f6](https://github.com/zackwag/caddy-ui/commit/cf5d2f6198dc2c599070c046ec8fd03215e20df4))

## [2.14.0](https://github.com/zackwag/caddy-ui/compare/v2.13.1...v2.14.0) (2026-10-10)


### Features

* export the active theme as a custom-theme JSON file ([#176](https://github.com/zackwag/caddy-ui/issues/176)) ([c6642e9](https://github.com/zackwag/caddy-ui/commit/c6642e9fa78312f178361c9f5c18067291c30ef6))

## [2.13.1](https://github.com/zackwag/caddy-ui/compare/v2.13.0...v2.13.1) (2026-10-10)


### Bug Fixes

* keep Caddyfile history when the default instance is replaced ([#175](https://github.com/zackwag/caddy-ui/issues/175)) ([bb2129a](https://github.com/zackwag/caddy-ui/commit/bb2129a78ce3a0e5daa850a22a151cacc3da5f58))

## [2.13.0](https://github.com/zackwag/caddy-ui/compare/v2.12.1...v2.13.0) (2026-10-10)


### Features

* show a diff of Caddyfile snapshots in version history ([#173](https://github.com/zackwag/caddy-ui/issues/173)) ([902b275](https://github.com/zackwag/caddy-ui/commit/902b27583a46949a1927336a97aa04771f00003a))

## [2.12.1](https://github.com/zackwag/caddy-ui/compare/v2.12.0...v2.12.1) (2026-10-10)


### Bug Fixes

* serve favicon from an absolute path and add SVG/touch icons ([#170](https://github.com/zackwag/caddy-ui/issues/170)) ([f1c0b18](https://github.com/zackwag/caddy-ui/commit/f1c0b186f09cde9405d2496bd88382edeff47ad7))

## [2.12.0](https://github.com/zackwag/caddy-ui/compare/v2.11.3...v2.12.0) (2026-10-10)


### Features

* add route maintenance mode toggle ([#156](https://github.com/zackwag/caddy-ui/issues/156)) ([7da83be](https://github.com/zackwag/caddy-ui/commit/7da83bea995e38f6eb7a0ff316e6aa8711502c74))

## [2.11.3](https://github.com/zackwag/caddy-ui/compare/v2.11.2...v2.11.3) (2026-10-10)


### Bug Fixes

* bundle the caddy binary again for local mode ([#161](https://github.com/zackwag/caddy-ui/issues/161)) ([3918218](https://github.com/zackwag/caddy-ui/commit/39182181027bb250402b21d27b6499227f3ad37f))

## [2.11.2](https://github.com/zackwag/caddy-ui/compare/v2.11.1...v2.11.2) (2026-10-10)


### Bug Fixes

* say why the TLS certs path couldn't be read ([#162](https://github.com/zackwag/caddy-ui/issues/162)) ([7631d77](https://github.com/zackwag/caddy-ui/commit/7631d777a9ed35850789889cfc9d338c3d0d8392))

## [2.11.1](https://github.com/zackwag/caddy-ui/compare/v2.11.0...v2.11.1) (2026-10-10)


### Bug Fixes

* stop reporting implicitly managed TLS certs as orphaned ([#160](https://github.com/zackwag/caddy-ui/issues/160)) ([6b59ca4](https://github.com/zackwag/caddy-ui/commit/6b59ca41edaea02ad549af895cdb6a66bc3d5245))

## [2.11.0](https://github.com/zackwag/caddy-ui/compare/v2.10.0...v2.11.0) (2026-10-09)


### Features

* add favicon matching the UI branding ([#157](https://github.com/zackwag/caddy-ui/issues/157)) ([c1c5ea2](https://github.com/zackwag/caddy-ui/commit/c1c5ea26961b83c809cc7fc6d3b09c33e2740e0e))

## [2.10.0](https://github.com/zackwag/caddy-ui/compare/v2.9.0...v2.10.0) (2026-10-07)


### Features

* notify when a route goes down or recovers ([#141](https://github.com/zackwag/caddy-ui/issues/141)) ([ab76ad6](https://github.com/zackwag/caddy-ui/commit/ab76ad6547aa3cf3db1fe73dc1d06df97de51f14))

## [2.9.0](https://github.com/zackwag/caddy-ui/compare/v2.8.0...v2.9.0) (2026-10-07)


### Features

* use route check results on the Routes page ([#140](https://github.com/zackwag/caddy-ui/issues/140)) ([7555573](https://github.com/zackwag/caddy-ui/commit/75555736990baf628ebb4c1a26ad9a918c352f22))

## [2.8.0](https://github.com/zackwag/caddy-ui/compare/v2.7.0...v2.8.0) (2026-10-06)


### Features

* export route check uptime in Prometheus metrics ([#139](https://github.com/zackwag/caddy-ui/issues/139)) ([c273880](https://github.com/zackwag/caddy-ui/commit/c2738808e04eb90d501787921255206af36b8cab))


### Bug Fixes

* use the shared upstream check for the status endpoint's upstream count ([#138](https://github.com/zackwag/caddy-ui/issues/138)) ([f6f53ad](https://github.com/zackwag/caddy-ui/commit/f6f53ad5fb39b06b7c2061692cfa9a52f425051d))

## [2.7.0](https://github.com/zackwag/caddy-ui/compare/v2.6.3...v2.7.0) (2026-10-05)


### Features

* optional route checks for end-to-end uptime ([#132](https://github.com/zackwag/caddy-ui/issues/132)) ([48952c4](https://github.com/zackwag/caddy-ui/commit/48952c4a19642ffa9ddbfdcb11384ae1c41e6d46))


### Bug Fixes

* say "routes" in the Routes Online card when route checks are on ([#136](https://github.com/zackwag/caddy-ui/issues/136)) ([99b6d09](https://github.com/zackwag/caddy-ui/commit/99b6d094e1584cb4fe00d3b9261810e7fcec2415))

## [2.6.3](https://github.com/zackwag/caddy-ui/compare/v2.6.2...v2.6.3) (2026-10-05)


### Bug Fixes

* keep last good metrics when a refresh fails ([#128](https://github.com/zackwag/caddy-ui/issues/128)) ([167c40d](https://github.com/zackwag/caddy-ui/commit/167c40dc894b4591d2b31a82846cb588a7b99ac9))
* record shared upstreams once per check and drop admin URL trailing slash ([#133](https://github.com/zackwag/caddy-ui/issues/133)) ([d5377eb](https://github.com/zackwag/caddy-ui/commit/d5377eb452dc77c5ad4fbc2e2e1321e2b53a3bcb))

## [2.6.2](https://github.com/zackwag/caddy-ui/compare/v2.6.1...v2.6.2) (2026-10-05)


### Bug Fixes

* detect offline upstreams without passive health checks ([#130](https://github.com/zackwag/caddy-ui/issues/130)) ([9357b14](https://github.com/zackwag/caddy-ui/commit/9357b1467daf8e5ade83815df4346db643457643))

## [2.6.1](https://github.com/zackwag/caddy-ui/compare/v2.6.0...v2.6.1) (2026-10-05)


### Bug Fixes

* stop Metrics page redrawing on auto refresh ([#127](https://github.com/zackwag/caddy-ui/issues/127)) ([d2fa409](https://github.com/zackwag/caddy-ui/commit/d2fa40905bf078c3a7aa942398ed3cd6131623c4))

## [2.6.0](https://github.com/zackwag/caddy-ui/compare/v2.5.0...v2.6.0) (2026-10-05)


### Features

* expose upstream uptime in Prometheus metrics and the Metrics page ([7a6b0cd](https://github.com/zackwag/caddy-ui/commit/7a6b0cdda342c92c687667a963ba53ccc165c1b5))
* upstream uptime in Prometheus metrics and Metrics page ([#122](https://github.com/zackwag/caddy-ui/issues/122)) ([7a6b0cd](https://github.com/zackwag/caddy-ui/commit/7a6b0cdda342c92c687667a963ba53ccc165c1b5))

## [2.5.0](https://github.com/zackwag/caddy-ui/compare/v2.4.1...v2.5.0) (2026-10-05)


### Features

* route status history modal ([#90](https://github.com/zackwag/caddy-ui/issues/90)) ([3943adf](https://github.com/zackwag/caddy-ui/commit/3943adf1b207c2eda90419b37c149f554f289865))

## [2.4.1](https://github.com/zackwag/caddy-ui/compare/v2.4.0...v2.4.1) (2026-10-04)


### Bug Fixes

* Update Dockerfile to node:24-alpine ([#123](https://github.com/zackwag/caddy-ui/issues/123)) ([fd1d5ee](https://github.com/zackwag/caddy-ui/commit/fd1d5ee215268abd39a52c7c607a6c4d57015812))

## [2.4.0](https://github.com/zackwag/caddy-ui/compare/v2.3.1...v2.4.0) (2026-09-29)


### Features

* record upstream checks continuously, independent of the dashboard ([#112](https://github.com/zackwag/caddy-ui/issues/112)) ([77b3273](https://github.com/zackwag/caddy-ui/commit/77b32731ab68c4886d148e5ebf6dd9ad7695070d))

## [2.3.1](https://github.com/zackwag/caddy-ui/compare/v2.3.0...v2.3.1) (2026-09-28)


### Bug Fixes

* derive hardcoded colors from theme variables app-wide ([#105](https://github.com/zackwag/caddy-ui/issues/105)) ([b0772b8](https://github.com/zackwag/caddy-ui/commit/b0772b8d0e995d139343df28b1f731ec3f4b4c95))

## [2.3.0](https://github.com/zackwag/caddy-ui/compare/v2.2.2...v2.3.0) (2026-09-28)


### Features

* support custom themes via THEMES_PATH folder scan ([#103](https://github.com/zackwag/caddy-ui/issues/103)) ([f74f073](https://github.com/zackwag/caddy-ui/commit/f74f07307248786f226a38c81ed6e008ec407065))

## [2.2.2](https://github.com/zackwag/caddy-ui/compare/v2.2.1...v2.2.2) (2026-09-27)


### Bug Fixes

* declare color-scheme so browser dark-mode extensions back off ([#101](https://github.com/zackwag/caddy-ui/issues/101)) ([2a20007](https://github.com/zackwag/caddy-ui/commit/2a200074688432a844c90a40c820a9751107743c))

## [2.2.1](https://github.com/zackwag/caddy-ui/compare/v2.2.0...v2.2.1) (2026-09-27)


### Bug Fixes

* prevent empty scrollable space below content on short pages ([#98](https://github.com/zackwag/caddy-ui/issues/98)) ([2e41c76](https://github.com/zackwag/caddy-ui/commit/2e41c762d4503633d554c410df0965b6e017375f))

## [2.2.0](https://github.com/zackwag/caddy-ui/compare/v2.1.0...v2.2.0) (2026-09-27)


### Features

* theme picker with 26 palettes, server-side settings, and first-run welcome ([#96](https://github.com/zackwag/caddy-ui/issues/96)) ([30bfc8a](https://github.com/zackwag/caddy-ui/commit/30bfc8ac971e0fb41f2850541c39efa768463748))

## [2.1.0](https://github.com/zackwag/caddy-ui/compare/v2.0.0...v2.1.0) (2026-09-27)


### Features

* persist per-instance uptime history with configurable retention ([#93](https://github.com/zackwag/caddy-ui/issues/93)) ([2455e68](https://github.com/zackwag/caddy-ui/commit/2455e683ee25fc8d3f41577cf70d0d570148a985))

## [2.0.0](https://github.com/zackwag/caddy-ui/compare/v1.23.0...v2.0.0) (2026-09-27)


### ⚠ BREAKING CHANGES

* add multi-Caddy instance support ([#73](https://github.com/zackwag/caddy-ui/issues/73))

### Features

* add multi-Caddy instance support ([#73](https://github.com/zackwag/caddy-ui/issues/73)) ([5a99b7b](https://github.com/zackwag/caddy-ui/commit/5a99b7bd6383014af43296103c55edc344a71b9b))

## [1.23.0](https://github.com/zackwag/caddy-ui/compare/v1.22.0...v1.23.0) (2026-09-26)


### Features

* add :edge Docker tag built on every push to main ([#89](https://github.com/zackwag/caddy-ui/issues/89)) ([779b828](https://github.com/zackwag/caddy-ui/commit/779b828fa8557390c3c08dae889a802b69688184))


### Bug Fixes

* add ref input to beta workflow ([#75](https://github.com/zackwag/caddy-ui/issues/75)) ([56fd55c](https://github.com/zackwag/caddy-ui/commit/56fd55c2f0cfbe5e2bb1662f72be47e0e4872b9d))
* clarify misleading "new installation" log reason ([#88](https://github.com/zackwag/caddy-ui/issues/88)) ([b09df85](https://github.com/zackwag/caddy-ui/commit/b09df855d8f65aed1f37f3fe9065a91de4be46b7))
* use short SHA for beta version string ([41e66e8](https://github.com/zackwag/caddy-ui/commit/41e66e8786ed18bbe1ace5855028f9562bd09619))
* use short SHA for beta version string ([#77](https://github.com/zackwag/caddy-ui/issues/77)) ([cc5ab3b](https://github.com/zackwag/caddy-ui/commit/cc5ab3bbd7678176669fcb78e04006d7b478d04a))

## [1.22.0](https://github.com/zackwag/caddy-ui/compare/v1.21.2...v1.22.0) (2026-09-20)


### Features

* add sortable Title column to route table ([#71](https://github.com/zackwag/caddy-ui/issues/71)) ([8116634](https://github.com/zackwag/caddy-ui/commit/81166345ed72363e700a7e176ac6ef70978f46f9))

## [1.21.2](https://github.com/zackwag/caddy-ui/compare/v1.21.1...v1.21.2) (2026-09-20)


### Bug Fixes

* resolve Caddyfile env vars when matching site blocks ([#69](https://github.com/zackwag/caddy-ui/issues/69)) ([4c60d88](https://github.com/zackwag/caddy-ui/commit/4c60d88ebcf76c9b83c17d2186dd21eee81bc0cd))

## [1.21.1](https://github.com/zackwag/caddy-ui/compare/v1.21.0...v1.21.1) (2026-09-20)


### Bug Fixes

* set trust proxy for rate limiter behind Caddy ([#66](https://github.com/zackwag/caddy-ui/issues/66)) ([05225f6](https://github.com/zackwag/caddy-ui/commit/05225f61a9728c8f56f664978878de9d403f7d7c))

## [1.21.0](https://github.com/zackwag/caddy-ui/compare/v1.20.1...v1.21.0) (2026-09-20)


### Features

* inline caddyfile editor in edit modal with title comments ([#62](https://github.com/zackwag/caddy-ui/issues/62)) ([4763183](https://github.com/zackwag/caddy-ui/commit/4763183da8240a3ad3782061dd6aa0462f8fe5f6))


### Bug Fixes

* add API rate limiting ([#63](https://github.com/zackwag/caddy-ui/issues/63)) ([52a8383](https://github.com/zackwag/caddy-ui/commit/52a8383f3df49bfd787aeeb81e808e02225696a7))

## [1.20.1](https://github.com/zackwag/caddy-ui/compare/v1.20.0...v1.20.1) (2026-09-20)


### Bug Fixes

* mobile view fixes across the app ([#60](https://github.com/zackwag/caddy-ui/issues/60)) ([11dff29](https://github.com/zackwag/caddy-ui/commit/11dff295772e3d4cb8b9872d7a8cfba51031ae82))

## [1.20.0](https://github.com/zackwag/caddy-ui/compare/v1.19.0...v1.20.0) (2026-09-19)


### Features

* **ci:** detect caddyfile-codemirror vocabulary updates automatically ([#58](https://github.com/zackwag/caddy-ui/issues/58)) ([1665e70](https://github.com/zackwag/caddy-ui/commit/1665e703ff76eb5e085f83a57889d0a5def5fb36))

## [1.19.0](https://github.com/zackwag/caddy-ui/compare/v1.18.1...v1.19.0) (2026-09-18)


### Features

* add ESLint for backend and frontend ([#56](https://github.com/zackwag/caddy-ui/issues/56)) ([3d2b5f9](https://github.com/zackwag/caddy-ui/commit/3d2b5f90d304571982092861d170332ff6468cf0))

## [1.18.1](https://github.com/zackwag/caddy-ui/compare/v1.18.0...v1.18.1) (2026-09-17)


### Bug Fixes

* **ci:** use RELEASE_PLEASE_TOKEN so releases trigger downstream workflows ([#53](https://github.com/zackwag/caddy-ui/issues/53)) ([62d6e4a](https://github.com/zackwag/caddy-ui/commit/62d6e4aea4eeb25d2308f3137465f68e7740873d))

## [1.18.0](https://github.com/zackwag/caddy-ui/compare/v1.17.0...v1.18.0) (2026-09-17)


### Features

* **ci:** adopt release-please ([#51](https://github.com/zackwag/caddy-ui/issues/51)) ([c2d81c7](https://github.com/zackwag/caddy-ui/commit/c2d81c7c6d15803fab86e0b61b8b4eea66a5f667))

## Version 2.19.9 Release Notes

Compatible with OpenSearch and OpenSearch Dashboards version 2.19.9

### Infrastructure

* Bump Cypress GitHub Action to v7.4.10 in the S3 Cypress workflow to fix Node.js >= 24.20 compatibility ([#13401](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13401))

### Maintenance

* Bump version to 2.19.8 ([#13022](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13022))
* Bump version to 2.19.9 ([#13286](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13286))
* Remediate 23 CVEs by bumping faker-js, modelcontextprotocol/sdk, axios, browserslist, decode-uri-component, markdown-it, moment, node-forge, pbkdf2, postcss-selector-parser, and zod ([#13294](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13294))
* Update axios to 1.20.0, pbkdf2 to 3.1.7, and node-forge to 1.4.1 to fix 14 CVEs ([#13297](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13297))
* Add a CommonJS shim for decode-uri-component 0.5.1 to fix two denial-of-service CVEs while preserving Node 18 compatibility ([#13341](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13341))
* Bump @modelcontextprotocol/sdk to 1.32.2 and follow-redirects to 1.16.3 to fix seven security advisories ([#13361](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13361))
* Fix five CVEs by bumping cross-spawn to 7.1.2, body-parser to 2.4.0, fast-uri to 3.1.9, and ip-address to 10.7.7 ([#13379](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13379))
* Fix three CVEs by bumping cookie to 0.7.2, qs to 6.17.2, and uuid to 11.1.1 ([#13397](https://github.com/opensearch-project/OpenSearch-Dashboards/pull/13397))

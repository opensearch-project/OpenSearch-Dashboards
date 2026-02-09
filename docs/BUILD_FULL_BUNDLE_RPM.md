# Building Full OpenSearch Dashboards Bundle (RPM) with All Plugins and Security

This guide describes how to build a complete OpenSearch Dashboards distributable including all built-in plugins and the Security plugin, and package it as an RPM.

## Prerequisites

- Node.js and Yarn as specified in [.nvmrc](../.nvmrc)
- Clone this repository and the Security Dashboards plugin (see below)

## 1. Bootstrap the project

```bash
yarn osd bootstrap
```

## 2. Include the Security plugin (optional but recommended for your setup)

The Security plugin is maintained in a separate repository. To include it in the build:

1. Clone the Security Dashboards plugin into the `plugins` directory:

   ```bash
   cd /path/to/OpenSearch-Dashboards
   git clone https://github.com/opensearch-project/security-dashboards-plugin.git plugins/securityDashboards
   cd plugins/securityDashboards
   yarn build
   cd ../..
   ```

2. Follow any additional setup from the [security-dashboards-plugin Developer Guide](https://github.com/opensearch-project/security-dashboards-plugin/blob/main/DEVELOPER_GUIDE.md#install-opensearch-dashboards-with-security-dashboards-plugin) if needed.

## 3. Build the RPM

Build the Linux x64 RPM (includes all platform plugins from `src/plugins` and any plugins in `plugins/`):

```bash
yarn build --rpm --skip-archives
```

The RPM artifact will be under `target/` (e.g. `target/linux-x86_64/` or the configured output directory).

To build without packaging (tarballs only):

```bash
yarn build --skip-os-packages
```

To build for a specific platform only:

```bash
yarn build-platform --linux --skip-os-packages
```

Then create the RPM from the built output if needed.

## 4. Configuration (opensearch_dashboards.yml)

After installing the RPM, configure OpenSearch Dashboards to connect to your OpenSearch cluster. Place your settings in `/etc/opensearch-dashboards/opensearch_dashboards.yml` (or the equivalent path on your system). Example that matches your provided YAML:

```yaml
server.port: 5601
server.host: "0.0.0.0"
status.allowAnonymous: true

opensearch.hosts: [https://localhost:9200]
opensearch.ssl.verificationMode: none
opensearch.username: kibanaserver
opensearch.password: kibanaserver
opensearch.requestHeadersWhitelist: [authorization, securitytenant]

opensearch_security.multitenancy.enabled: false
opensearch_security.multitenancy.tenants.preferred: [Global]
opensearch_security.readonly_mode.roles: [kibana_read_only]
opensearch_security.cookie.secure: false
```

Adjust `opensearch.hosts`, credentials, and security settings to match your OpenSearch cluster.

## 5. Run OpenSearch Dashboards

After installing the RPM and configuring `opensearch_dashboards.yml`, start the service (e.g. `systemctl start opensearch-dashboards` or the script provided by the package) and open the UI at `http://<host>:5601`.

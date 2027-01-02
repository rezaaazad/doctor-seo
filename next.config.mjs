export default {
  output: "standalone",
  serverExternalPackages: ["undici", "cheerio"],
  experimental: { cpus: 2 },
};

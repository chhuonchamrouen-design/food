const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};
http.createServer((request, response) => {
  let url;
  try {
    url = decodeURIComponent((request.url || "/").split("?")[0]);
  } catch {
    response.writeHead(400);
    response.end("Invalid URL");
    return;
  }

  if (url === "/") url = "/fonend/HTML/Home/Mainpage.html";
  const file = path.resolve(root, `.${url}`);
  if (!file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(file, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end(error.code === "ENOENT" ? "Not found" : "Unable to read file");
      return;
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(file).toLowerCase()] || "application/octet-stream"
    });
    response.end(content);
  });
}).listen(5500, "0.0.0.0", () => {
  console.log("Yummy KH frontend: http://127.0.0.1:5500/fonend/HTML/Home/Mainpage.html");
  console.log("To use on a phone, open the same page using this computer's local network IP address.");
});

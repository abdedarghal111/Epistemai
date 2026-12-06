/**
 * robots.txt: no se rastrea nada (el portal es privado).
 */
export function GET() {
    return new Response(`User-agent: *
Disallow: /
`)
}

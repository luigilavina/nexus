import type { INestApplication } from "@nestjs/common";

const securityHeaders = {
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

interface HeaderResponse {
	setHeader(name: string, value: string): void;
}

export function configureHttpSecurity(app: INestApplication): void {
	app.getHttpAdapter().getInstance().disable("x-powered-by");
	app.use(
		(
			_request: unknown,
			response: HeaderResponse,
			next: () => void,
		) => {
			for (const [name, value] of Object.entries(securityHeaders)) {
				response.setHeader(name, value);
			}
			next();
		},
	);
}

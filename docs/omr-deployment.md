# OMR runtime deployment

Build from repository root using `docker build -f Dockerfile.omr -t timetable-omr .`.

Deploy to a container host with a private, backed-up PostgreSQL database. Use the existing backend PostgreSQL connection configuration and authentication settings; inject credentials at runtime, never in the image.

Run the existing PostgreSQL migration command in a one-off container after backup and schema review, with PG_ALLOW_SCHEMA_MIGRATION=YES. Do not enable schema modification in normal application containers.

Check `pdfinfo -v`, `pdftoppm -v`, `tesseract --version` and `tesseract --list-langs` inside the container. Enable OMR_ENABLE_POPPLER=YES and OMR_ENABLE_TESSERACT=YES only after verifying these tools and applying host-level CPU, memory and request limits. Run native parsers with restricted privileges and isolated temporary storage. Keep native packages patched. The current native processing implementation is not a dedicated sandbox.

Verify health, authentication, assigned teacher permissions, PDF rendering, OCR and result approval on disposable synthetic records before production use. Confirm reverse proxy upload limits and request deadlines. PDF uploads currently have a 4 MiB limit; OCR crops have a 1 MiB limit. Rendered PDF pages are derived images, not the source document. Retain original scans under the institution's retention policy.

The Dockerfile is an alternative deployment path, not a change to the existing live hosting configuration. Vercel serverless execution is not assumed to include native executables. No database migration or production deployment is performed by this configuration alone.

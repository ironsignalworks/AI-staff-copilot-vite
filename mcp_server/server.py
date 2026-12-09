import json

from mcp.server.fastmcp import FastMCP

from retrieval import get_sop_catalog, get_sop_files, read_sop, search_sop_manuals


mcp = FastMCP("hotel-sop-manuals")


@mcp.resource("sop://catalog")
def sop_catalog() -> str:
    """List SOPs available for retrieval and viewing."""
    return json.dumps(get_sop_catalog())


def _make_sop_reader(document_path):
    def _read_document() -> str:
        return read_sop(document_path)

    return _read_document


def _register_sop_resources() -> None:
    for path in get_sop_files():
        mcp.resource(f"sop://{path.stem}")(_make_sop_reader(path))


_register_sop_resources()


mcp.tool()(search_sop_manuals)


if __name__ == "__main__":
    mcp.run(transport="stdio")

import unittest

from app import mcp_manager


class BuiltinMcpServer(unittest.IsolatedAsyncioTestCase):
    async def asyncTearDown(self):
        await mcp_manager.shutdown()

    async def test_lists_bioinformatics_tools(self):
        tools = await mcp_manager.list_tools("bio")
        names = {t["name"] for t in tools}
        self.assertGreaterEqual(len(names), 15)
        for expected in ("pubmed_search", "geo_search", "ensembl_lookup", "uniprot_search", "pdb_entry", "alphafold_prediction", "kegg_find", "gprofiler_enrichment"):
            self.assertIn(expected, names)
        tool = next(t for t in tools if t["name"] == "pubmed_search")
        self.assertEqual(tool["inputSchema"]["type"], "object")
        self.assertIn("query", tool["inputSchema"]["properties"])

    async def test_rejects_unknown_tool(self):
        result = await mcp_manager.call_tool("bio", "not-a-real-tool", {})
        self.assertTrue(result["is_error"])
        self.assertIn("Unknown tool", result["text"])


if __name__ == "__main__":
    unittest.main()

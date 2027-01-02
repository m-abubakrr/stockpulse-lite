import unittest

from langchain_core.documents import Document

from backend.rag import retrieve_answer


class FakeStore:
    def __init__(self, documents):
        self.documents = documents
        self.query = None

    def similarity_search(self, query, k):
        self.query = query
        return self.documents[:k]


class RetrieveAnswerTests(unittest.TestCase):
    def test_expands_common_retail_question_before_retrieval(self):
        document = Document(
            page_content="Retail demand can vary with holidays and seasonal patterns.",
            metadata={"source": "Inventory Management"},
        )
        store = FakeStore([document])

        answer = retrieve_answer(store, "How should I plan for a busy season?")

        self.assertIn("seasonal demand holidays", store.query)
        self.assertEqual([source["title"] for source in answer["sources"]], ["Inventory Management"])

    def test_does_not_return_an_unmatched_excerpt_as_an_answer(self):
        document = Document(
            page_content="AOV is total sales revenue divided by distinct invoices.",
            metadata={"source": "Retail Kpis"},
        )
        store = FakeStore([document])

        answer = retrieve_answer(store, "Explain quantum widgets")

        self.assertEqual(answer["sources"], [])
        self.assertIn("couldn't find supporting material", answer["answer"])

    def test_blank_question_does_not_query_store(self):
        store = FakeStore([])

        answer = retrieve_answer(store, "   ")

        self.assertIsNone(store.query)
        self.assertEqual(answer["sources"], [])

    def test_returns_the_matching_definition_not_a_truncated_markdown_chunk(self):
        document = Document(
            page_content=(
                "# Retail KPI definitions\n\n"
                "## Average order value (AOV)\n\n"
                "`AOV = total sales revenue / number of distinct invoices` "
                "for the same selected period and filters.\n\n"
                "## Repeat purchase rate\n\n"
                "`Repeat purchase rate = identified customers with more than "
                "one distinct invoice / all identified customers with at least "
                "one invoice`. A customer without a `Customer ID` cannot be "
                "linked across invoices and is excluded from both parts of "
                "this calculation.\n\n"
                "The percentage is not representative of unknown customers "
                "unless missing IDs are assumed to behave like identified ones."
            ),
            metadata={"source": "Retail Kpis"},
        )
        store = FakeStore([document])

        answer = retrieve_answer(store, "What is the repeat purchase rate?")

        self.assertIn("Repeat purchase rate =", answer["answer"])
        self.assertIn("identified customers", answer["answer"])
        self.assertIn("not representative of unknown customers", answer["answer"])
        self.assertNotIn("Average order value", answer["answer"])
        self.assertNotIn("`", answer["answer"])
        self.assertTrue(answer["answer"].endswith("behave like identified ones."))
        self.assertEqual(answer["sources"][0]["title"], "Retail Kpis")
        self.assertEqual(answer["sources"][0]["snippet"], answer["answer"])


if __name__ == "__main__":
    unittest.main()

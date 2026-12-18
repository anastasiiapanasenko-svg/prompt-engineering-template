import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { Recipe } from '@/types/recipe'
import {
  analyzeNutrition,
  type NutritionAiRequest,
  type NutritionAiResult,
  type NutritionDietaryTag,
  type NutritionMetric,
  localizedApiErrorMessage,
} from '@/lib/api'
import type { Language } from '@/lib/i18n'

type AnalysisMode = NutritionAiRequest['scenario']
type IngredientDraft = { id: number; name: string; grams: string }

const metricLabels: Record<Language, Record<NutritionMetric, string>> = {
  en: {
    calories: 'Calories',
    protein: 'Protein',
    fats: 'Fats',
    carbs: 'Carbohydrates',
    tags: 'Dietary tags',
  },
  uk: {
    calories: 'Калорії',
    protein: 'Білки',
    fats: 'Жири',
    carbs: 'Вуглеводи',
    tags: 'Дієтичні теги',
  },
}

const tagLabels: Record<Language, Record<NutritionDietaryTag, string>> = {
  en: {
    vegetarian: 'Vegetarian',
    vegan: 'Vegan',
    'gluten-free': 'Gluten-free',
  },
  uk: {
    vegetarian: 'Вегетаріанська',
    vegan: 'Веганська',
    'gluten-free': 'Без глютену',
  },
}

const metricOrder: NutritionMetric[] = [
  'calories',
  'protein',
  'fats',
  'carbs',
  'tags',
]
const defaultMetrics = [...metricOrder]

const localizedRecipeName = (recipe: Recipe, language: Language) =>
  language === 'uk' ? recipe.uk.name : recipe.name

export function NutritionAiPanel({
  recipes,
  language,
}: {
  recipes: Recipe[]
  language: Language
}) {
  const [mode, setMode] = useState<AnalysisMode>('recipe')
  const [recipeId, setRecipeId] = useState(recipes[0]?.id ?? '')
  const [ingredients, setIngredients] = useState<IngredientDraft[]>([
    { id: 0, name: '', grams: '' },
  ])
  const [nextIngredientId, setNextIngredientId] = useState(1)
  const [question, setQuestion] = useState('')
  const [metrics, setMetrics] = useState<NutritionMetric[]>(defaultMetrics)
  const [result, setResult] = useState<NutritionAiResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const selectedRecipe = recipes.find((recipe) => recipe.id === recipeId)
  const text = {
    en: {
      title: 'AI nutritionist',
      description: 'Nutrition estimates and food substitution insights',
      recipeMode: 'Choose a recipe',
      ingredientsMode: 'Your ingredients',
      questionMode: 'Ask a question',
      recipe: 'Recipe from the catalog',
      ingredients: 'Ingredients and weight',
      addIngredient: 'Add ingredient',
      removeIngredient: 'Remove',
      ingredientName: 'Ingredient',
      grams: 'Grams',
      question: 'Your nutrition or substitution question',
      questionPlaceholder: 'e.g. What can replace butter in this recipe?',
      metrics: 'Choose what to analyze',
      submit: 'Analyze',
      analyzing: 'Analyzing…',
      answer: 'Answer',
      reasoning: 'Reasoning',
      estimateDisclaimer:
        'Estimates are for general food information only, not medical or allergy advice.',
      selectMetric: 'Select at least one metric.',
      enterIngredients: 'Enter an ingredient and a positive weight in grams.',
      selectRecipe: 'Choose a recipe from the catalog.',
      enterQuestion: 'Enter a question about food nutrition or substitutions.',
      requestFailed: 'The analysis could not be completed. Please try again.',
      noTags: 'No supported dietary tags identified.',
    },
    uk: {
      title: 'AI-нутріціолог',
      description: 'Оцінка поживності та поради щодо заміни продуктів',
      recipeMode: 'Обрати рецепт',
      ingredientsMode: 'Мої продукти',
      questionMode: 'Поставити питання',
      recipe: 'Рецепт із каталогу',
      ingredients: 'Продукти та вага',
      addIngredient: 'Додати продукт',
      removeIngredient: 'Видалити',
      ingredientName: 'Продукт',
      grams: 'Грами',
      question: 'Питання про поживність або заміну',
      questionPlaceholder: 'Напр., чим замінити вершкове масло в рецепті?',
      metrics: 'Оберіть показники для аналізу',
      submit: 'Розрахувати',
      analyzing: 'Аналізуємо…',
      answer: 'Відповідь',
      reasoning: 'Обґрунтування',
      estimateDisclaimer:
        'Це приблизна загальна інформація про їжу, а не медична порада чи гарантія безпеки алергенів.',
      selectMetric: 'Оберіть хоча б один показник.',
      enterIngredients: 'Вкажіть продукт і його вагу в грамах більше нуля.',
      selectRecipe: 'Оберіть рецепт із каталогу.',
      enterQuestion: 'Введіть питання про поживність або заміну продуктів.',
      requestFailed: 'Не вдалося виконати аналіз. Спробуйте ще раз.',
      noTags: 'Підтверджених дієтичних тегів не знайдено.',
    },
  }[language]

  const updateMetric = (metric: NutritionMetric, checked: boolean) => {
    setMetrics((current) =>
      checked
        ? [...current, metric]
        : current.filter((selected) => selected !== metric),
    )
    setResult(null)
  }

  const addIngredient = () => {
    setIngredients((current) => [
      ...current,
      { id: nextIngredientId, name: '', grams: '' },
    ])
    setNextIngredientId((current) => current + 1)
  }

  const updateIngredient = (
    id: number,
    field: 'name' | 'grams',
    value: string,
  ) => {
    setIngredients((current) =>
      current.map((ingredient) =>
        ingredient.id === id ? { ...ingredient, [field]: value } : ingredient,
      ),
    )
    setResult(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setResult(null)

    if (metrics.length === 0) {
      setError(text.selectMetric)
      return
    }

    let request: NutritionAiRequest
    if (mode === 'recipe') {
      if (!selectedRecipe) {
        setError(text.selectRecipe)
        return
      }
      const recipeIngredients =
        language === 'uk'
          ? selectedRecipe.uk.ingredients
          : selectedRecipe.ingredients
      request = {
        scenario: 'recipe',
        recipeId: selectedRecipe.id,
        recipe: {
          name: localizedRecipeName(selectedRecipe, language),
          servings: selectedRecipe.servings,
          ingredients: recipeIngredients.map(({ name, quantity }) => ({
            name,
            quantity,
          })),
        },
        metrics,
      }
    } else if (mode === 'ingredients') {
      const normalizedIngredients = ingredients.map((ingredient) => ({
        name: ingredient.name.trim(),
        grams: Number(ingredient.grams),
      }))
      if (
        normalizedIngredients.some(
          (ingredient) =>
            !ingredient.name ||
            !Number.isFinite(ingredient.grams) ||
            ingredient.grams <= 0,
        )
      ) {
        setError(text.enterIngredients)
        return
      }
      request = {
        scenario: 'ingredients',
        ingredients: normalizedIngredients,
        metrics,
      }
    } else {
      if (!question.trim()) {
        setError(text.enterQuestion)
        return
      }
      request = { scenario: 'question', question: question.trim(), metrics }
    }

    setIsLoading(true)
    try {
      setResult(await analyzeNutrition(request))
    } catch (requestError) {
      setError(
        localizedApiErrorMessage(requestError, language) || text.requestFailed,
      )
    } finally {
      setIsLoading(false)
    }
  }

  const formatValue = (value: number) =>
    new Intl.NumberFormat(language === 'uk' ? 'uk-UA' : 'en-US', {
      maximumFractionDigits: 1,
    }).format(value)

  return (
    <Card className="mb-6 border border-amber-400/25 bg-[#120a06]/45 text-[#fef3c7] shadow-[0_12px_36px_rgba(0,0,0,0.42)] backdrop-blur-xl">
      <CardHeader className="p-5 pb-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle className="text-xl text-amber-100">
              <span aria-hidden="true">✦ </span>
              {text.title}
            </CardTitle>
            <CardDescription className="mt-1 text-amber-100/65">
              {text.description}
            </CardDescription>
          </div>
          <p className="text-xs text-amber-100/60">{text.estimateDisclaimer}</p>
        </div>
      </CardHeader>
      <CardContent className="p-5 pt-2">
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4"
        >
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-amber-100">
              {language === 'uk' ? 'Режим аналізу' : 'Analysis mode'}
            </legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['recipe', text.recipeMode],
                  ['ingredients', text.ingredientsMode],
                  ['question', text.questionMode],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={[
                    'cursor-pointer rounded-full border px-3 py-2 text-sm transition focus-within:ring-2 focus-within:ring-amber-300',
                    mode === value
                      ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
                      : 'border-amber-200/15 bg-amber-950/20 text-amber-100/70 hover:bg-amber-900/35',
                  ].join(' ')}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="nutrition-mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => {
                      setMode(value)
                      setError(null)
                      setResult(null)
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {mode === 'recipe' ? (
            <label className="block max-w-2xl space-y-1.5 text-sm font-medium">
              <span>{text.recipe}</span>
              <select
                value={recipeId}
                onChange={(event) => {
                  setRecipeId(event.target.value)
                  setResult(null)
                }}
                className="w-full rounded-xl border border-amber-300/25 bg-[#120a06]/75 px-3 py-2.5 text-[#fef3c7] outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                {recipes.map((recipe) => (
                  <option key={recipe.id} value={recipe.id}>
                    {localizedRecipeName(recipe, language)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {mode === 'ingredients' ? (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">
                {text.ingredients}
              </legend>
              {ingredients.map((ingredient, index) => (
                <div
                  key={ingredient.id}
                  className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]"
                >
                  <label
                    className="sr-only"
                    htmlFor={`ai-ingredient-${ingredient.id}`}
                  >
                    {`${text.ingredientName} ${index + 1}`}
                  </label>
                  <input
                    id={`ai-ingredient-${ingredient.id}`}
                    value={ingredient.name}
                    onChange={(event) =>
                      updateIngredient(
                        ingredient.id,
                        'name',
                        event.target.value,
                      )
                    }
                    placeholder={text.ingredientName}
                    maxLength={100}
                    className="min-w-0 rounded-xl border border-amber-300/20 bg-[#120a06]/65 px-3 py-2 text-sm text-[#fef3c7] outline-none placeholder:text-amber-100/40 focus-visible:ring-2 focus-visible:ring-amber-300"
                  />
                  <label
                    className="sr-only"
                    htmlFor={`ai-grams-${ingredient.id}`}
                  >
                    {`${text.grams} ${index + 1}`}
                  </label>
                  <input
                    id={`ai-grams-${ingredient.id}`}
                    type="number"
                    min="0.1"
                    step="any"
                    value={ingredient.grams}
                    onChange={(event) =>
                      updateIngredient(
                        ingredient.id,
                        'grams',
                        event.target.value,
                      )
                    }
                    placeholder={text.grams}
                    className="rounded-xl border border-amber-300/20 bg-[#120a06]/65 px-3 py-2 text-sm text-[#fef3c7] outline-none placeholder:text-amber-100/40 focus-visible:ring-2 focus-visible:ring-amber-300"
                  />
                  {ingredients.length > 1 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setIngredients((current) =>
                          current.filter((item) => item.id !== ingredient.id),
                        )
                      }
                      className="text-amber-100"
                    >
                      {text.removeIngredient}
                    </Button>
                  ) : null}
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addIngredient}
                className="text-amber-100"
              >
                + {text.addIngredient}
              </Button>
            </fieldset>
          ) : null}

          {mode === 'question' ? (
            <label className="block max-w-2xl space-y-1.5 text-sm font-medium">
              <span>{text.question}</span>
              <textarea
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value)
                  setResult(null)
                }}
                placeholder={text.questionPlaceholder}
                maxLength={1200}
                rows={2}
                className="w-full resize-y rounded-xl border border-amber-300/20 bg-[#120a06]/65 px-3 py-2 text-sm text-[#fef3c7] outline-none placeholder:text-amber-100/40 focus-visible:ring-2 focus-visible:ring-amber-300"
              />
            </label>
          ) : null}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-amber-100">
              {text.metrics}
            </legend>
            <div className="flex flex-wrap gap-2">
              {metricOrder.map((metric) => (
                <label
                  key={metric}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200/15 bg-amber-950/20 px-3 py-2 text-sm text-amber-100/80 transition hover:bg-amber-900/35 focus-within:ring-2 focus-within:ring-amber-300"
                >
                  <input
                    type="checkbox"
                    checked={metrics.includes(metric)}
                    onChange={(event) =>
                      updateMetric(metric, event.target.checked)
                    }
                    className="h-4 w-4 accent-amber-500"
                  />
                  {metricLabels[language][metric]}
                </label>
              ))}
            </div>
          </fieldset>

          <Button
            type="submit"
            disabled={isLoading}
            className="rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 font-semibold text-[#120a06] hover:from-amber-300 hover:to-yellow-400"
          >
            {isLoading ? text.analyzing : text.submit}
          </Button>
        </form>

        {error ? (
          <p
            className="mt-4 rounded-lg border border-red-300/25 bg-red-950/25 p-3 text-sm text-red-100"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {isLoading ? (
          <p
            className="mt-4 text-sm text-amber-100/70"
            role="status"
            aria-live="polite"
          >
            {text.analyzing}
          </p>
        ) : null}
        {result ? (
          <section
            className="mt-5 space-y-4 rounded-2xl border border-amber-300/20 bg-amber-950/20 p-4"
            aria-live="polite"
          >
            <div>
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-amber-300">
                {text.answer}
              </h3>
              <p className="text-sm leading-relaxed text-amber-50">
                {result.answer}
              </p>
            </div>
            {metrics.some((metric) => metric !== 'tags') ? (
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ['calories', 'kcal'],
                    ['protein', 'g'],
                    ['fats', 'g'],
                    ['carbs', 'g'],
                  ] as const
                ).map(([metric, unit]) =>
                  metrics.includes(metric) && result[metric] !== undefined ? (
                    <div
                      key={metric}
                      className="rounded-xl border border-amber-300/15 bg-[#120a06]/40 p-3"
                    >
                      <dt className="text-xs text-amber-100/65">
                        {metricLabels[language][metric]}
                      </dt>
                      <dd className="mt-1 text-lg font-semibold text-amber-200">
                        {formatValue(result[metric])} {unit}
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
            ) : null}
            {metrics.includes('tags') ? (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-amber-100">
                  {metricLabels[language].tags}
                </h3>
                {result.tags?.length ? (
                  <ul className="flex flex-wrap gap-2">
                    {result.tags.map((tag) => (
                      <li
                        key={tag}
                        className="rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-sm text-amber-100"
                      >
                        {tagLabels[language][tag]}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-amber-100/65">{text.noTags}</p>
                )}
              </div>
            ) : null}
            <div>
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-amber-300">
                {text.reasoning}
              </h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-amber-50/85">
                {result.reasoning}
              </p>
            </div>
          </section>
        ) : null}
      </CardContent>
    </Card>
  )
}

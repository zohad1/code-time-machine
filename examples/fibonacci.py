def fibonacci(n):
    if n < 2:
        return n
    before = fibonacci(n - 1)
    earlier = fibonacci(n - 2)
    return before + earlier


answer = fibonacci(6)
print(answer)
